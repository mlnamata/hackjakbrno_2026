"""OCR naskenovaných zpráv (#31): tesseract (čeština) on-prem, bez cloudu a bez LLM.

Naše podklady (data/zadani/*.pdf) jsou skeny bez textové vrstvy. OCR text má chyby („SpOz“, „Průměmá“, „AH!“),
proto jsou vzory tolerantní a výsledek je vždy jen NÁVRH k potvrzení lékařem (varování ocr_review).
Bez nainstalovaného tesseractu (CI, Windows) vrací pdf_text None → import zůstane ve stavu needs_ocr.
"""

from __future__ import annotations

import io
import re
from collections import Counter
from datetime import date

from app.domain.sleep import hpa_to_cmh2o, parse_hm

NUM = r"(\d+(?:[.,]\d+)?)"
RC = re.compile(r"(?<!\d)(\d{6})\s*/\s*(\d{3,4})(?!\d)")


def available() -> bool:
    try:
        import pytesseract

        pytesseract.get_tesseract_version()
        return True
    except Exception:  # noqa: BLE001 - chybí modul nebo binárka tesseract
        return False


def pdf_text(data: bytes, done=lambda text: False, max_pages: int = 8, resolution: int = 300) -> str | None:
    """OCR stránek po jedné; skončí, jakmile `done(text)` vrátí True (šetří čas na Pi)."""
    if not available():
        return None
    import pdfplumber
    import pytesseract

    text = ""
    with pdfplumber.open(io.BytesIO(data)) as pdf:
        for page in pdf.pages[:max_pages]:
            img = page.to_image(resolution=resolution).original  # barevně: v šedi se ztrácí hodnoty SpO2
            text += pytesseract.image_to_string(img, lang="ces") + "\n\f\n"
            if done(text):
                break
    return text


def _f(s: str | None) -> float | None:
    return float(s.replace(",", ".")) if s else None


def _grab(pattern: str, text: str) -> str | None:
    m = re.search(pattern, text, re.I)
    return m.group(1) if m else None


def _date(s: str | None) -> str | None:
    if not s:
        return None
    d, m, y = re.split(r"[.\-]", s)[:3]
    try:
        return date(int(y), int(m), int(d)).isoformat()
    except ValueError:
        return None


def rc(text: str) -> str | None:
    """Nejčastější RČ v textu: OCR občas přečte číslici špatně (…/4179 místo …/4170), hlavička je na každé straně."""
    found = Counter(f"{m.group(1)}/{m.group(2)}" for m in RC.finditer(text))
    return found.most_common(1)[0][0] if found else None


def pg_ready(text: str) -> bool:
    return bool(rc(text) and re.search(r"AHI:\s*" + NUM, text) and re.search(r"ODI:\s*" + NUM, text))


def parse_pg(text: str) -> dict:
    """Zpráva z polygrafického vyšetření (Noxturnal, FN Brno) po OCR → {identity, values, recording_date}."""
    values = {"ahi": _f(_grab(r"AHI:\s*" + NUM, text)), "odi": _f(_grab(r"ODI:\s*" + NUM, text)),
              "si_pct": _f(_grab(r"SI\s*\(index chr\w+\)\s*:\s*" + NUM, text)),
              "spo2_mean_pct": _f(_grab(r"Pr\w*m\w*\s+SpO\S*\s*:\s*" + NUM, text)),
              "spo2_min_pct": _f(_grab(r"Minim\w*\s+SpO\S*\s*:\s*" + NUM, text)),
              "t90_pct": _f(_grab(r"SpO\S*\s+Duration\s*<\s*90\s*%\s*" + NUM, text)),
              "height_cm": _f(_grab(r"V[ýy][šs]ka:\s*" + NUM, text)),
              "weight_kg": _f(_grab(r"V[áa]ha:\s*" + NUM, text))}
    name = _grab(r"([A-ZÁČĎÉĚÍŇÓŘŠŤÚŮÝŽ]{2,}\s+[A-ZÁČĎÉĚÍŇÓŘŠŤÚŮÝŽ]{2,})\s*\n\s*\d{6}\s*/", text)
    rec = _date(_grab(r"Datum vy\w+:\s*(\d{1,2}\.\d{1,2}\.\d{4})", text))
    return {"identity": {"rc": rc(text), "name": name, "birth_date": None},
            "values": {k: v for k, v in values.items() if v is not None}, "recording_date": rec,
            "study_type": "psg" if re.search(r"polysomnograf", text, re.I) else "pg"}


def prisma_ready(text: str) -> bool:
    return bool(re.search(r"Pr\w*m\.?\s*u\w*it\w*\s+\d+:\d{2}", text) and re.search(r"nar\.\s*\d", text))


def parse_prisma(text: str) -> dict:
    """Report prismaCLOUD „PŘEHLED“ + ambulantní zpráva (S002) po OCR → souhrn terapie (bez nočních dat)."""
    usage = _grab(r"Pr\w*m\.?\s*u\w*it\w*\s+(\d+:\d{2})\s*h", text)
    p_hpa = _f(_grab(r"Tlak\s*\(medi\w+\)\s*" + NUM + r"\s*hPa", text))
    period = re.search(r"(\d{2}\.\d{2}\.\d{4})\s*[—–-]\s*(\d{2}\.\d{2}\.\d{4})", text)
    name = _grab(r"\n\s*([A-ZÁČĎÉĚÍŇÓŘŠŤÚŮÝŽ][a-záčďéěíňóřšťúůýž]+\s+[A-ZÁČĎÉĚÍŇÓŘŠŤÚŮÝŽ][a-záčďéěíňóřšťúůýž]+)\s*\n"
                 r"\s*nar\.", text)
    summary = {"pct_ge4h": _f(_grab(r">=\s*4\s*/?\s*hod\.?\s*:\s*" + NUM + r"\s*%", text)),
               "avg_usage_h_all": round(parse_hm(usage) / 60, 2) if usage else None,
               "ahi_mean": _f(_grab(r"rAHI:\s*" + NUM, text)),
               "leak_median_l_min": _f(_grab(r"Leak:\s*medi\w+\s*" + NUM, text)),
               "leak_p95_l_min": _f(_grab(r"95th\s*perc\.?\s*" + NUM, text)),
               "pressure_median_cmh2o": hpa_to_cmh2o(p_hpa) if p_hpa is not None else None}
    born = _date(_grab(r"nar\.\s*(\d{2}\.\d{2}\.\d{4})", text))
    return {"identity": {"rc": rc(text), "name": name, "birth_date": born},
            "device": {"model": _grab(r"(prisma\s+\w+\s+max)", text), "serial": _grab(r"SN\s+(\d{6,})", text),
                       "manufacturer": "Löwenstein"},
            "period": {"from": _date(period.group(1)), "to": _date(period.group(2))} if period else None,
            "summary": {k: v for k, v in summary.items() if v is not None}}
