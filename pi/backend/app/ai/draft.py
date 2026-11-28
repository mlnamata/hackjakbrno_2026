"""AI návrh textu sekce zprávy (docs/04 §5.6 `POST /reports/{id}/ai-draft`, AGENTS.md §3).

AI jen navrhuje: výsledek má vždy `ai: true`, v editoru je vizuálně odlišený a do záznamu jde až po potvrzení lékařem
(finalize pak přidá `meta.security` AIAST). Klinické hodnoty počítá deterministický kód, AI je jen přeformuluje.

- AI_PROVIDER=gemini + GEMINI_API_KEY + AI_MODEL → Gemini generateContent (jen syntetická data!)
- jinak `mock`: vrátí text sestavený pravidly beze změny. Neslouží jako AI, jen ukazuje tok návrh → potvrzení.
"""

from __future__ import annotations

import httpx

from app.config import Settings, get_settings

MOCK_MODEL = "mock (bez jazykového modelu, ukázka toku)"

PROMPT = """Jsi asistent lékaře spánkové ambulance. Přepiš sekci „{title}“ lékařské zprávy do stručné odborné češtiny.
Pravidla:
- Použij jen fakta z podkladů níže. Nic nedomýšlej.
- Nepřidávej diagnózy, hodnoty ani doporučení, která v podkladech nejsou.
- Když údaj chybí, napiš „údaj chybí“.
- Čísla a jednotky ponech přesně tak, jak jsou v podkladech.
- Bez jmen a rodných čísel, pacienta označuj jen pseudonymem.
- Vrať jen text sekce, bez nadpisu a bez formátování Markdown.

Současný text sekce (sestavený pravidly):
{current}

Celá zpráva (podklady):
{report}
"""


def model_name(settings: Settings | None = None) -> str:
    s = settings or get_settings()
    if s.ai_provider == "gemini" and s.gemini_api_key and s.ai_model:
        return s.ai_model
    return MOCK_MODEL


def _gemini(prompt: str, s: Settings) -> str:
    # ponytail: neověřeno bez klíče (#48); formát dle Gemini REST v1beta generateContent
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{s.ai_model}:generateContent"
    body = {"contents": [{"role": "user", "parts": [{"text": prompt}]}], "generationConfig": {"temperature": 0.2}}
    r = httpx.post(url, json=body, headers={"x-goog-api-key": s.gemini_api_key}, timeout=20)  # proxy Vercelu má 25 s
    r.raise_for_status()
    parts = r.json()["candidates"][0]["content"]["parts"]
    return "".join(p.get("text", "") for p in parts).strip()


def draft_section(report: dict, key: str, settings: Settings | None = None) -> tuple[str, str]:
    """Vrátí (text návrhu, model). Prázdná sekce → „údaj chybí“ (AI z ničeho nic nevymýšlí)."""
    s = settings or get_settings()
    sec = next(x for x in report["sections"] if x["key"] == key)
    current = (sec.get("text") or "").strip()
    model = model_name(s)
    if not current:
        return "údaj chybí", model
    if model == MOCK_MODEL:
        return current, model
    text = _gemini(PROMPT.format(title=sec["title"], current=current, report=report.get("text_mono", "")), s)
    return (text or "údaj chybí"), model
