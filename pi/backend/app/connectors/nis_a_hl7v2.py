"""NIS-A: simulovaný „AMIS-like“ nemocniční systém. Rozhraní HL7 v2.5.1 ORU^R01 + text zprávy.

V produkci by se zpráva posílala přes MLLP/integrační engine; v demu ji ukládáme do simulované schránky
(tabulka deliveries), kterou ukazuje stránka /integrace.
"""

from __future__ import annotations

from datetime import UTC, date, datetime, timedelta

from app import store
from app.connectors import nis_directory
from app.connectors.base import ClinicalReport, Delivery, PatientDemographics, ScheduledItem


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

    def fetch_patient(self, rc: str) -> PatientDemographics | None:
        """Příjem pacienta podle RČ: QRY^A19 → simulátor AMIS → ADR^A19 (v produkci MLLP / integrační engine)."""
        query = build_qry_a19(rc)
        reply = _sim_adr_a19(query)
        found = parse_adr_a19(reply, self.id)
        if found:
            found.exchange = f"→ {query.replace(chr(13), chr(10))}\n\n← {reply.replace(chr(13), chr(10))}"
        return found

    def fetch_schedule(self, rc: str, today: date) -> tuple[list[ScheduledItem], str]:
        """Rozvrh pacienta na jiných odděleních: SQM^S25 → simulátor AMIS → SRR^S26 se segmenty SCH."""
        ts = datetime.now(UTC).strftime("%Y%m%d%H%M%S")
        lo = (today - timedelta(days=30)).strftime("%Y%m%d")
        hi = (today + timedelta(days=90)).strftime("%Y%m%d")
        msh = "MSH|^~\\&|SOMNOFLOW|FNBRNO-SPANKOVE-CENTRUM|NIS-A|FNBRNO"
        query = "\r".join([f"{msh}|{ts}||SQM^S25^SQM_S25|S{ts}|P|2.5.1",
                            f"QRD|{ts}|R|I|S{ts}|||50^RD|{hl7_escape(rc)}^^^RCIS|APN", f"QRF||{lo}|{hi}"])
        rows = nis_directory.schedule_for(rc, today.isoformat())
        sch = []
        for i, r in enumerate(rows):
            when = r["start"].replace("-", "").replace("T", "").replace(":", "")
            sch.append(f"SCH|{i + 1}||||||{hl7_escape(r['title'])}||{when}|||||||||||||||{hl7_escape(r['department'])}")
        back = "MSH|^~\\&|NIS-A|FNBRNO|SOMNOFLOW|FNBRNO-SPANKOVE-CENTRUM"
        reply = "\r".join([f"{back}|{ts}||SRR^S26^SRR_S26|R{ts}|P|2.5.1", f"MSA|AA|S{ts}", *sch])
        items = [ScheduledItem(r["start"], r["end"], r["department"], r["title"], r["category"], self.id) for r in rows]
        return items, f"→ {query.replace(chr(13), chr(10))}\n\n← {reply.replace(chr(13), chr(10))}"

    def send_report(self, report: ClinicalReport) -> Delivery:
        msg = build_oru_r01(report)
        did = store.add_delivery(self.id, report.patient_id, "x-application/hl7-v2+er7", msg, "delivered")
        return Delivery(nis=self.id, status="delivered", content_type="x-application/hl7-v2+er7",
                        payload_preview=msg[:1500].replace("\r", "\n"), delivery_id=did)


def build_qry_a19(rc: str, now: datetime | None = None) -> str:
    """Dotaz na demografii pacienta podle RČ (HL7 v2.5.1 QRY^A19, segmenty MSH a QRD)."""
    ts = (now or datetime.now(UTC)).strftime("%Y%m%d%H%M%S")
    return "\r".join([
        f"MSH|^~\\&|SOMNOFLOW|FNBRNO-SPANKOVE-CENTRUM|NIS-A|FNBRNO|{ts}||QRY^A19^QRY_A19|Q{ts}|P|2.5.1",
        f"QRD|{ts}|R|I|Q{ts}|||1^RD|{hl7_escape(rc)}^^^RCIS|DEM",
    ])


def _sim_adr_a19(query: str) -> str:
    """Odpověď simulátoru AMIS: ADR^A19 s PID, nebo AE, když RČ NIS nezná."""
    qrd = next(s for s in query.split("\r") if s.startswith("QRD"))
    rc = qrd.split("|")[8].split("^")[0]
    qid = qrd.split("|")[4]
    p = nis_directory.lookup(rc)
    ts = datetime.now(UTC).strftime("%Y%m%d%H%M%S")
    head = f"MSH|^~\\&|NIS-A|FNBRNO|SOMNOFLOW|FNBRNO-SPANKOVE-CENTRUM|{ts}||ADR^A19^ADR_A19|R{qid}|P|2.5.1"
    if not p:
        return "\r".join([head, f"MSA|AE|{qid}|Pacient nenalezen"])
    pid = (f"PID|1||{p['rc']}^^^RCIS||{hl7_escape(p['family'])}^{hl7_escape(p['given'])}||"
           f"{p['birth_date'].replace('-', '')}|{'F' if p['sex'] == 'female' else 'M'}")
    return "\r".join([head, f"MSA|AA|{qid}", f"QRD|{qrd.split('|', 1)[1]}", pid, f"IN1|1||{p['insurer']}"])


def parse_adr_a19(msg: str, source: str = "nis-a") -> PatientDemographics | None:
    segs = {s.split("|", 1)[0]: s.split("|") for s in msg.split("\r") if s}
    if "PID" not in segs or segs.get("MSA", [None, "AE"])[1] != "AA":
        return None
    pid = segs["PID"]
    name = pid[5].split("^")
    d = pid[7]
    return PatientDemographics(
        rc=pid[3].split("^")[0], family=name[0], given=name[1] if len(name) > 1 else "",
        birth_date=f"{d[:4]}-{d[4:6]}-{d[6:8]}", sex="female" if pid[8] == "F" else "male",
        insurer=segs["IN1"][3] if "IN1" in segs and len(segs["IN1"]) > 3 else None, source=source)
