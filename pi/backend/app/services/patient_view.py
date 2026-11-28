"""Pohled na pacienta nad jeho FHIR resources → tvary API z docs/04 §5.3–5.4 (PatientRow, PatientDetail, …).

Logika převzatá ze scripts/make_examples.py (Claude-1), „dnešek“ je parametr. Výpočty dělá app/domain.
"""

from __future__ import annotations

from datetime import date, timedelta

from app import store
from app.domain import cz
from app.domain.alerts import AlertInput, Night, evaluate, is_new_on_pap
from app.domain.sleep import (
    adherence,
    ahi_severity,
    component_entitlements,
    excused_nights,
    pap_visit_plan,
    vzp_signal_code,
)
from app.fhir import codes as fhir_codes
from app.services import order_history

DIARY_LABEL = {"nemoc": "nemoc", "spatny_spanek": "špatný spánek", "maska": "potíže s maskou",
               "cesta": "na cestách, bez přístroje", "jine": "jiné"}
DIARY_EXPLAINS = {"nemoc", "maska", "cesta"}  # důvody, které vysvětlují nenošení přístroje
USAGE_ALERTS = {"non_use", "low_adherence"}

SEX_CS = {"female": "žena", "male": "muž"}
ANTHRO = {"8302-2": "height_cm", "29463-7": "weight_kg", "39156-5": "bmi", "neck-circ": "neck_cm",
          "waist-circ": "waist_cm", "hip-circ": "hip_cm", "waist-hip-ratio": "waist_hip_ratio",
          "waist-height-ratio": "waist_height_ratio", "8867-4": "heart_rate"}


def is_ess_response(qr: dict) -> bool:
    """QuestionnaireResponse z dotazníku ESS. Noční protokol PSG a předkontrolní dotazník jsou také
    QuestionnaireResponse, mezi dotazníky ESS ale nepatří (jinak „ESS None b.“ a prázdný sloupec)."""
    q = qr.get("questionnaire") or ""
    return not q or q.split("|")[0] == fhir_codes.Q_ESS  # starší záznamy bez odkazu na dotazník jsou ESS


def code_of(r: dict) -> str:
    coding = r.get("code", {}).get("coding") or [{}]
    return coding[0].get("code", "")


def comp(o: dict, code: str):
    for c in o.get("component", []):
        if c["code"]["coding"][0]["code"] == code:
            return c.get("valueQuantity", {}).get("value", c.get("valueBoolean"))
    return None


class PatientView:
    def __init__(self, res: dict[str, list[dict]], today: date):
        # Jen Observation s časem a kódem: kopie hodnot ve finalizované zprávě (nis_b build_bundle) nebo data
        # z cizích systémů nemají effectiveDateTime a dřív shodily detail pacienta (KeyError).
        obs = [o for o in res.get("Observation", []) if o.get("effectiveDateTime") and o.get("code", {}).get("coding")]
        self.r, self.today = {**res, "Observation": obs}, today
        self.p = res["Patient"][0]
        self.id = self.p["id"]
        self.nights = sorted((o for o in obs if code_of(o) == "pap-night"), key=lambda o: o["effectiveDateTime"])
        self.night_by_day = {o["effectiveDateTime"][:10]: o for o in self.nights}
        self._sick: tuple[set, list] | None = None
        self.ess = sorted((o for o in obs if code_of(o) == "ess-total" and "valueInteger" in o),
                          key=lambda o: o["effectiveDateTime"])
        self.reports = sorted((r for r in res.get("DiagnosticReport", []) if r.get("effectiveDateTime")),
                              key=lambda r: r["effectiveDateTime"])
        self.obs_by_id = {o["id"]: o for o in obs}
        dus = res.get("DeviceUseStatement", [])
        self.issued = date.fromisoformat(dus[0]["timingPeriod"]["start"][:10]) if dus else None

    # --- základní údaje
    @property
    def age(self) -> int | None:
        if "birthDate" not in self.p:
            return None
        b = date.fromisoformat(self.p["birthDate"])
        return self.today.year - b.year - ((self.today.month, self.today.day) < (b.month, b.day))

    @property
    def display(self) -> str:
        sex = SEX_CS.get(self.p.get("gender"), "neuvedeno")
        return f"{self.id} · {sex}" + (f" · {self.age} let" if self.age is not None else "")

    @property
    def name(self) -> str | None:
        """Jméno a příjmení (v demu vymyšlené). Jen pro personál v aplikaci, do AI ani SMS nejde (tam `display`)."""
        n = (self.p.get("name") or [{}])[0]
        full = " ".join([*n.get("given", []), n.get("family", "")]).strip()
        return full or None

    @property
    def rc(self) -> str | None:
        """Rodné číslo ve tvaru 545301/4170 (v demu fiktivní, s neplatnou kontrolní číslicí)."""
        rc = next((i["value"] for i in self.p.get("identifier", []) if i.get("system", "").endswith("/rcis")), None)
        return f"{rc[:6]}/{rc[6:]}" if rc and len(rc) > 6 else rc

    def report_value(self, kind: str, metric: str) -> float | None:
        for rep in reversed(self.reports):
            if code_of(rep) == kind and f"{rep['id']}-{metric}" in self.obs_by_id:
                return self.obs_by_id[f"{rep['id']}-{metric}"]["valueQuantity"]["value"]
        return None

    def usage(self, d: date) -> float | None:
        o = self.night_by_day.get(d.isoformat())
        return comp(o, "pap-usage") if o else None

    def window(self, days: int) -> list[date]:
        start = self.today - timedelta(days=days)
        if self.issued and self.issued > start:
            start = self.issued
        return [start + timedelta(days=i) for i in range((self.today - start).days)]

    # --- PAP
    def pap_summary(self, days: int = 30) -> dict | None:
        win = self.window(days)
        if not self.issued or not win:
            return None
        excused, _ = self.sick()
        a = adherence([self.usage(d) for d in win], [d in excused for d in win] if excused else None)
        used = [self.night_by_day[d.isoformat()] for d in win if self.usage(d)]

        def mean(code: str) -> float | None:
            vals = [v for v in (comp(o, code) for o in used) if v is not None]
            return round(sum(vals) / len(vals), 1) if vals else None

        code, text = self.vzp(a.compliant)
        return {"days": days, "nights_total": a.nights_total, "nights_used": a.nights_used,
                "nights_ge4h": a.nights_ge4h, "pct_ge4h": a.pct_ge4h, "category": a.category,
                "avg_usage_h_all": a.avg_usage_h_all, "avg_usage_h_used": a.avg_usage_h_used,
                "ahi_mean": mean("pap-ahi"), "leak_p95_l_min": mean("pap-leak-p95"),
                "pressure_median_cmh2o": mean("pap-pressure-median"), "vzp_code": {"code": code, "text": text},
                "excused_nights": sorted(d.isoformat() for d in win if d in excused)}

    def sick(self) -> tuple[set[date], list[dict]]:
        """Omluvené noci a epizody nemoci delší než 14 nocí (deník pacienta, docs/28 §F4), jednou na pohled."""
        if self._sick is None:
            eps = [{"id": e["id"], "date_from": date.fromisoformat(e["date_from"]),
                    "date_to": date.fromisoformat(e["date_to"]) if e["date_to"] else None,
                    "extended_until": date.fromisoformat(e["extended_until"]) if e.get("extended_until") else None}
                   for e in store.sick_episodes(self.id)]
            usage = {date.fromisoformat(d): comp(o, "pap-usage") for d, o in self.night_by_day.items()}
            self._sick = excused_nights(eps, usage, self.today) if eps else (set(), [])
        return self._sick

    def vzp(self, good: bool) -> tuple[str, str]:
        controls = [e for e in self.r.get("Encounter", []) if "kontrola" in e["type"][0]["text"].lower()]
        last = max((date.fromisoformat(e["period"]["start"][:10]) for e in controls), default=None)
        # „chodí na kontroly“ = kontrola za posledních 13 měsíců nebo terapie mladší 13 měsíců
        attends = (last and (self.today - last).days <= 400) or (self.issued and (self.today - self.issued).days <= 400)
        return vzp_signal_code(bool(attends), good)

    def pap_plan(self) -> list[dict] | None:
        """Plán kontrol od zahájení PAP s vyznačenými uskutečněnými kontrolami (Encounter „kontrola“)."""
        if not self.issued:
            return None
        done = [date.fromisoformat(e["period"]["start"][:10]) for e in self.r.get("Encounter", [])
                if "kontrola" in e["type"][0]["text"].lower()]
        return pap_visit_plan(self.issued, self.today, done)

    def next_visit(self) -> str | None:
        future = sorted(a["start"] for a in self.r.get("Appointment", [])
                        if a.get("status") != "cancelled" and a["start"][:10] >= self.today.isoformat())
        return future[0][:10] if future else None

    def nightly(self, days: int = 90) -> list[dict]:
        since = (self.today - timedelta(days=days)).isoformat()
        return [{"date": n["effectiveDateTime"][:10], "usage_h": comp(n, "pap-usage"), "ahi": comp(n, "pap-ahi"),
                 "leak_p95_l_min": comp(n, "pap-leak-p95"), "pressure_median_cmh2o": comp(n, "pap-pressure-median"),
                 "humidifier": comp(n, "pap-humidifier")}
                for n in self.nights if since <= n["effectiveDateTime"][:10] < self.today.isoformat()]

    def night_map(self) -> dict[date, Night]:
        """Noci před „dneškem“ jako doménové objekty (pro pravidla varování a eskalaci)."""
        out: dict[date, Night] = {}
        for n in self.nights:
            d = date.fromisoformat(n["effectiveDateTime"][:10])
            if d < self.today:
                out[d] = Night(d, comp(n, "pap-usage"), comp(n, "pap-ahi"), comp(n, "pap-leak-p95"))
        return out

    # --- varování
    def alerts(self) -> list[dict]:
        s = self.pap_summary(30)
        nights = self.night_map()
        nv = self.next_visit()
        found = evaluate(AlertInput(
            today=self.today, device_issued=self.issued, nights=nights,
            adherence_30d_pct=s["pct_ge4h"] if s else None,
            ess_values=[o["valueInteger"] for o in self.ess],
            ahi_diag=self.report_value("pg", "ahi") or self.report_value("psg", "ahi"),
            driving=store.get_attr(self.id, "driving"),
            next_visit=date.fromisoformat(nv) if nv else None,
            excused=self.sick()[0], long_sickness=self.sick()[1]))
        day = self.today.strftime("%Y%m%d")
        note = self.diary_context()
        return [{"id": f"{self.id}-alert-{a.code.replace('_', '-')}-{day}", "patient_id": self.id,
                 "patient_display": self.display, "patient_name": self.name,  # jméno jen pro UI personálu
                 "code": a.code, "severity": a.severity,
                 "text": a.text + (f" · {note}" if note and a.code in USAGE_ALERTS else ""),
                 "evidence": {**a.evidence, **({"patient_diary": note} if note and a.code in USAGE_ALERTS else {})},
                 "created_at": f"{self.today.isoformat()}T07:00:00Z", "status": "open"}
                for a in found]

    def diary_context(self, days: int = 7) -> str | None:
        """Co pacient sám zapsal do deníku za poslední dny (nemoc apod.). Jen souvislost pro lékaře u varování
        na nenošení; závažnost varování se nemění (klinické pravidlo, AGENTS.md §3)."""
        since = (self.today - timedelta(days=days)).isoformat()
        hits = [d for d in store.list_diary(self.id, 20)
                if (d["date_to"] or self.today.isoformat()) >= since and d["kind"] in DIARY_EXPLAINS]
        if not hits:
            return None
        d = hits[0]
        until = f" do {cz.day(d['date_to'])}" if d["date_to"] else ""
        return f"pacient v deníku: {DIARY_LABEL[d['kind']]} od {cz.day(d['date_from'])}{until}"

    # --- tvary API
    def row(self) -> dict:
        dg = next((c for c in self.r.get("Condition", []) if c["code"]["coding"][0]["code"] == "G47.3"), None)
        ahi_diag = self.report_value("pg", "ahi")
        s = self.pap_summary(30)
        ess = [o["valueInteger"] for o in self.ess]
        return {"id": self.id, "display": self.display, "name": self.name, "rc": self.rc,
                "birth_date": self.p.get("birthDate"), "sex": self.p.get("gender"), "age": self.age,
                "dg": {"code": "G47.3", "text": dg["code"].get("text")} if dg else None,
                "severity": ahi_severity(ahi_diag), "ahi_diag": ahi_diag,
                "ahi_residual": s["ahi_mean"] if s else self.report_value("psg", "ahi"),
                "ess_last": ess[-1] if ess else None, "ess_delta": ess[-1] - ess[-2] if len(ess) > 1 else None,
                "on_pap": self.issued is not None, "new_on_pap": is_new_on_pap(self.issued, self.today),
                "adherence_30d_pct": s["pct_ge4h"] if s else None,
                "adherence_category": s["category"] if s else None,
                "alerts": [{"code": a["code"], "severity": a["severity"], "text": a["text"]} for a in self.alerts()],
                "next_visit": self.next_visit()}

    def detail(self) -> dict:
        d = self.row()
        d["conditions"] = [{"code": c["code"]["coding"][0]["code"], "text": c["code"].get("text"),
                            "onset": c.get("onsetDateTime"), "note": (c.get("note") or [{}])[0].get("text")}
                           for c in self.r.get("Condition", [])]
        d["medications"] = [{"text": m["medicationCodeableConcept"].get("text"),
                             "atc": (m["medicationCodeableConcept"].get("coding") or [{}])[0].get("code"),
                             "dosage": (m.get("dosage") or [{}])[0].get("text")}
                            for m in self.r.get("MedicationStatement", [])]
        dev = (self.r.get("Device") or [None])[0]
        d["device"] = None if not dev else {
            "manufacturer": dev.get("manufacturer"), "model": dev["deviceName"][0]["name"],
            "serial": dev.get("serialNumber"),
            "mode": dev["property"][0]["valueCode"][0]["text"],
            "settings": {p["type"]["text"]: f"{p['valueQuantity'][0]['value']} cm H2O"
                         for p in dev["property"] if "valueQuantity" in p},
            "issued": self.issued.isoformat() if self.issued else None}
        anthro: dict = {}
        for o in sorted(self.r.get("Observation", []), key=lambda o: o["effectiveDateTime"]):
            key = ANTHRO.get(code_of(o))
            if key and "valueQuantity" in o:
                anthro[key] = o["valueQuantity"]["value"]
                anthro["date"] = o["effectiveDateTime"][:10]
            elif code_of(o) == "85354-9":  # krevní tlak: panel se systolickým a diastolickým
                parts = {x["code"]["coding"][0]["code"]: x.get("valueQuantity", {}).get("value")
                         for x in o.get("component", [])}
                if parts.get("8480-6") and parts.get("8462-4"):
                    anthro["bp_sys"], anthro["bp_dia"] = parts["8480-6"], parts["8462-4"]
        d["anthropometry"] = anthro or None
        d["entitlements"] = (component_entitlements(self.issued, order_history.last_issued(self.id), self.today)
                             if self.issued else None)
        d["pap_plan"] = self.pap_plan()
        s = self.pap_summary(30)
        d["vzp_code"] = s["vzp_code"] if s else None
        return d

    def timeline(self) -> list[dict]:
        ev = []
        for qr in filter(is_ess_response, self.r.get("QuestionnaireResponse", [])):
            total = next((i["answer"][0].get("valueInteger") for i in qr.get("item", [])
                          if i.get("linkId") == "ess-total" and i.get("answer")), None)
            ev.append((qr["authored"], "questionnaire", "Dotazník ESS",
                       f"ESS {total} b." if total is not None else "neúplný dotazník, skóre chybí",
                       f"QuestionnaireResponse/{qr['id']}"))
        for rep in self.reports:
            kind = code_of(rep)
            ev.append((rep["effectiveDateTime"], "diagnostics" if kind == "pg" else "titration",
                       rep["code"].get("text"), rep.get("conclusion"), f"DiagnosticReport/{rep['id']}"))
        for dev in self.r.get("Device", []):
            if self.issued:
                ev.append((self.issued.isoformat(), "device", "Výdej PAP přístroje",
                           f"{dev.get('manufacturer')} {dev['deviceName'][0]['name']}", f"Device/{dev['id']}"))
        for e in self.r.get("Encounter", []):
            ev.append((e["period"]["start"], "visit", e["type"][0]["text"].capitalize(), "Proběhlá návštěva",
                       f"Encounter/{e['id']}"))
        for a in self.r.get("Appointment", []):
            ev.append((a["start"], "visit", a.get("description", "Kontrola"), "Plánovaná kontrola",
                       f"Appointment/{a['id']}"))
        for al in self.alerts():
            ev.append((al["created_at"], "alert", f"Varování: {al['code']}", al["text"], f"Flag/{al['id']}"))
        ev.sort(key=lambda e: e[0], reverse=True)
        return [{"date": d[:10], "kind": k, "title": t, "summary": s, "fhir_ref": f} for d, k, t, s, f in ev]

    def observations(self, codes: list[str] | None = None) -> dict:
        want = codes or ["ess-total", "ahi", "bmi"]
        out: dict[str, list] = {c: [] for c in want}
        if "ess-total" in out:
            out["ess-total"] = [{"date": o["effectiveDateTime"][:10], "value": o["valueInteger"], "unit": "{score}",
                                 "source": "ESS dotazník"} for o in self.ess]
        if "ahi" in out:
            for rep in self.reports:
                o = self.obs_by_id.get(f"{rep['id']}-ahi")
                if o:
                    out["ahi"].append({"date": rep["effectiveDateTime"][:10], "value": o["valueQuantity"]["value"],
                                       "unit": "/h", "source": code_of(rep).upper()})
            for n in self.nights[-90:]:
                if comp(n, "pap-usage"):
                    out["ahi"].append({"date": n["effectiveDateTime"][:10], "value": comp(n, "pap-ahi"),
                                       "unit": "/h", "source": "PAP"})
        if "bmi" in out:
            out["bmi"] = [{"date": o["effectiveDateTime"][:10], "value": o["valueQuantity"]["value"], "unit": "kg/m2",
                           "source": "antropometrie"} for o in self.r.get("Observation", []) if code_of(o) == "39156-5"]
        return out
