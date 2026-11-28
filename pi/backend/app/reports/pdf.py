"""PDF export zprávy (#24): text_mono 1:1 v neproporcionálním písmu, aby tabulky zůstaly zarovnané.

Font s českou diakritikou se embeduje (DejaVu Sans Mono z fonts-dejavu-core v Dockerfile, na Windows Consolas).
Bez fontu PDF nevzniká (lepší chyba než zpráva s rozbitou diakritikou).
"""

from __future__ import annotations

import os
from pathlib import Path

FONTS = ["/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf", "C:/Windows/Fonts/consola.ttf"]


def font_path() -> str | None:
    for f in [os.environ.get("REPORT_PDF_FONT", ""), *FONTS]:
        if f and Path(f).is_file():
            return f
    return None


def render_pdf(title: str, text_mono: str) -> bytes:
    from fpdf import FPDF
    from fpdf.enums import WrapMode, XPos, YPos

    font = font_path()
    if not font:
        raise RuntimeError("Chybí font s českou diakritikou pro PDF (REPORT_PDF_FONT)")
    pdf = FPDF(format="A4")
    pdf.set_title(title)
    pdf.set_creator("ClinicFlow")
    pdf.set_auto_page_break(True, margin=15)
    pdf.add_page()
    pdf.add_font("mono", fname=font)
    pdf.set_font("mono", size=9)
    for line in text_mono.splitlines() or [""]:
        pdf.multi_cell(0, 4.2, line or " ", wrapmode=WrapMode.CHAR, new_x=XPos.LMARGIN, new_y=YPos.NEXT)
    return bytes(pdf.output())


def render_bundle(title: str, documents: list[tuple[str, str]]) -> bytes:
    """Více dokumentů do jednoho PDF (export pro pojišťovnu, docs/25 §5): každý dokument začíná na nové straně,
    text 1:1 v neproporcionálním písmu jako u jednotlivé zprávy."""
    from fpdf import FPDF
    from fpdf.enums import WrapMode, XPos, YPos

    font = font_path()
    if not font:
        raise RuntimeError("Chybí font s českou diakritikou pro PDF (REPORT_PDF_FONT)")
    pdf = FPDF(format="A4")
    pdf.set_title(title)
    pdf.set_creator("ClinicFlow")
    pdf.set_auto_page_break(True, margin=15)
    pdf.add_font("mono", fname=font)
    for doc_title, text in documents:
        pdf.add_page()
        pdf.start_section(doc_title)  # záložka v PDF pro snadnou orientaci revizního lékaře
        pdf.set_font("mono", size=9)
        for line in text.splitlines() or [""]:
            pdf.multi_cell(0, 4.2, line or " ", wrapmode=WrapMode.WORD, new_x=XPos.LMARGIN, new_y=YPos.NEXT)
    return bytes(pdf.output())
