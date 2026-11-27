"""Textové embeddingy pro IRIS Vector Search (#47).

- AI_PROVIDER=gemini + GEMINI_API_KEY + AI_EMBED_MODEL → Gemini batchEmbedContents (jen syntetická data!)
- jinak deterministický „hashing“ mock: tokeny bez diakritiky, kořen = první 4 znaky (maska/masky/masku → mask),
  hash do 256 dimenzí, L2 normalizace. Lexikálně smysluplný, bez sítě, stejný výsledek na Pi i v CI.
"""

from __future__ import annotations

import hashlib
import math
import re
import unicodedata

import httpx

from app.config import Settings, get_settings

MOCK_DIM = 256
MOCK_MODEL = f"mock-hash-{MOCK_DIM}"
STOP = {"pro", "jen", "pri", "jako", "nebo", "the", "bez", "jsou", "dle", "pak", "tak", "kde", "ten", "tato"}


def tokens(text: str) -> list[str]:
    ascii_ = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode().lower()
    return [w[:4] for w in re.findall(r"[a-z0-9]+", ascii_) if len(w) >= 3 and w not in STOP]


def _mock(text: str) -> list[float]:
    vec = [0.0] * MOCK_DIM
    for tok in tokens(text):
        h = hashlib.blake2b(tok.encode(), digest_size=8).digest()
        vec[int.from_bytes(h[:4], "little") % MOCK_DIM] += 1.0 if h[4] & 1 else -1.0
    norm = math.sqrt(sum(v * v for v in vec)) or 1.0
    return [v / norm for v in vec]


def model_name(settings: Settings | None = None) -> str:
    s = settings or get_settings()
    if s.ai_provider == "gemini" and s.gemini_api_key and s.ai_embed_model:
        return s.ai_embed_model
    return MOCK_MODEL


def _gemini(texts: list[str], s: Settings) -> list[list[float]]:
    # ponytail: neověřeno bez klíče (#48); formát dle Gemini REST v1beta batchEmbedContents
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{s.ai_embed_model}:batchEmbedContents"
    out: list[list[float]] = []
    for i in range(0, len(texts), 100):  # limit dávky API
        body = {"requests": [{"model": f"models/{s.ai_embed_model}", "content": {"parts": [{"text": t}]}}
                             for t in texts[i:i + 100]]}
        r = httpx.post(url, json=body, headers={"x-goog-api-key": s.gemini_api_key}, timeout=30)
        r.raise_for_status()
        out += [e["values"] for e in r.json()["embeddings"]]
    return out


def embed(texts: list[str], settings: Settings | None = None) -> list[list[float]]:
    s = settings or get_settings()
    if model_name(s) != MOCK_MODEL:
        return _gemini(texts, s)
    return [_mock(t) for t in texts]


def cosine(a: list[float], b: list[float]) -> float:
    dot = sum(x * y for x, y in zip(a, b, strict=True))
    na, nb = math.sqrt(sum(x * x for x in a)), math.sqrt(sum(y * y for y in b))
    return dot / (na * nb) if na and nb else 0.0
