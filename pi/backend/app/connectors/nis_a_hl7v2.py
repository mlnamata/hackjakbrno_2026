"""NIS-A: simulovaný „AMIS-like“ nemocniční systém. Rozhraní HL7 v2.5.1 ORU^R01 + text zprávy.

V produkci by se zpráva posílala přes MLLP/integrační engine; v demu ji ukládáme do simulované schránky
(tabulka deliveries), kterou ukazuje stránka /integrace.
"""

from __future__ import annotations

from datetime import UTC, datetime

from app import store
from app.connectors.base import ClinicalReport, Delivery


def hl7_escape(value: str) -> str:
    """Escape dle HL7 v2 (oddělovače |^~\\&)."""
    return (
        str(value)
        .replace("\\", "\\E\\")
        .replace("|", "\\F\\")
        .replace("^", "\\S\\")
        .replace("~", "\\R\\")
        .replace("&", "\\T\\")
    )


def build_oru_r01(report: ClinicalReport, now: datetime | None = None) -> str:
    now = now or datetime.now(UTC)
    ts = now.strftime("%Y%m%d%H%M%S")
    seg = [
        f"MSH|^~\\&|SOMNOFLOW|FNBRNO-SPANKOVE-CENTRUM|NIS-A|FNBRNO|{ts}||ORU^R01^ORU_R01|"
        f"{hl7_escape(report.report_id)}|P|2.5.1|||AL|NE||UNICODE UTF-8",
        f"PID|1||{hl7_escape(report.patient_id)}^^^SOMNOFLOW^PI||{hl7_escape(report.patient_display)}",
        f"OBR|1||{hl7_escape(report.report_id)}|SLEEP-RPT^{hl7_escape(report.title)}^L|||{ts}",
    ]
    n = 0
    for ob in report.observations:
        n += 1
        vtype = "NM" if isinstance(ob.get("value"), int | float) else "ST"
        seg.append(
            f"OBX|{n}|{vtype}|{hl7_escape(ob['code'])}^{hl7_escape(ob['display'])}^L||{hl7_escape(ob['value'])}|"
            f"{hl7_escape(ob.get('unit', ''))}|||||F"
        )
    for line in report.text_mono.splitlines() or [""]:
        n += 1
        seg.append(f"OBX|{n}|TX|REPORT-TEXT^Text zprávy^L||{hl7_escape(line)}||||||F")
    return "\r".join(seg) + "\r"


class NisAHl7v2Connector:
    id = "nis-a"
    name = "NIS-A (AMIS-like, HL7 v2)"
    description = "Současný NIS: HL7 v2.5.1 ORU^R01 a text zprávy v neproporcionálním písmu pro vložení."

    def send_report(self, report: ClinicalReport) -> Delivery:
        msg = build_oru_r01(report)
        did = store.add_delivery(self.id, report.patient_id, "x-application/hl7-v2+er7", msg, "delivered")
        return Delivery(nis=self.id, status="delivered", content_type="x-application/hl7-v2+er7",
                        payload_preview=msg[:1500].replace("\r", "\n"), delivery_id=did)
