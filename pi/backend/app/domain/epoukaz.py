"""ePoukaz podle modulu AMIS*HD (manuál ICZ „NIS AMIS*HD MODUL ePoukaz“): datový model, kontrola formuláře
a stavový automat se dvěma sadami stavů (docs/25 §7).

- Jeden poukaz = jeden zdravotnický prostředek (jedna položka číselníku ZP).
- Primární stav „Stav ePoukazu“ a sekundární „Stav schválení“ (zdravotní pojišťovna).
- Akce předepisujícího lékaře: Uložit, Vystavit, Storno, Vyžádat podklady, Podklady dodány, Schváleno ZP, Zamítnuto ZP.
- Události druhé strany (výdejna, zdravotní pojišťovna) přicházejí z centrálního úložiště (služba SeznamPoukazuZmena);
  v simulátoru je vyvolává `POST /sim/epoukaz/{id}/event`.

Čistá logika bez I/O, testovatelná. Nic se klinicky nerozhoduje; jde o evidenci a oběh dokladu.
"""

from __future__ import annotations

from datetime import date, timedelta

# --- číselníky

TYPES = {"lecebna": "Léčebná/ortopedická pomůcka", "foniatricka": "Foniatrická pomůcka",
         "bryle": "Brýle/optická pomůcka"}
REIMBURSEMENT = {"PACIENT": "Pacient (hradí pacient)", "UHR1": "Úhrada 1 (základní úhrada)",
                 "UHR2": "Úhrada 2", "UHR3": "Úhrada 3"}
NOTIFY = ("SMS", "EMAIL")

STATES = {
    "rozpracovany": "Rozpracovaný", "ceka_na_podklady": "Čeká na podklady z výdejny", "predepsany": "Předepsaný",
    "pripravovany": "Připravovaný", "castecne_vydany": "Částečně vydaný", "plne_vydany": "Plně vydaný",
    "nedokonceny_vydej": "Nedokončený výdej", "pripravovane_podklady": "Připravované podklady",
    "vydejna_dodala_podklady": "Výdejna dodala podklady", "zruseny": "Zrušený",
}
APPROVALS = {
    "nevyzaduje": "Nevyžaduje schválení", "ke_schvaleni": "Ke schválení", "prevzato_zp": "Převzato ZP",
    "dozadani_zp": "Dožádání informací ZP", "schvaleny": "Schválený", "zamitnuty": "Zamítnutý",
}
# koncové stavy: poukaz se dál nemění
FINAL_STATES = {"plne_vydany", "zruseny"}

DEFAULT_VALIDITY_DAYS = 30  # stejně jako listinná podoba
MAX_VALIDITY_DAYS = 365  # ve výjimečných případech lékař prodlouží až na 1 rok


class TransitionError(ValueError):
    """Akce není v aktuálním stavu povolená (kód chyby v args[0])."""


def default_document(today: date) -> dict:
    return {
        "type": "lecebna", "issued_on": today.isoformat(),
        "valid_until": (today + timedelta(days=DEFAULT_VALIDITY_DAYS)).isoformat(),
        "note": None, "temporary": False, "months_temporary": None, "do_not_substitute": False,
        "item": {"code": None, "kod_szp": None, "name": None, "qty": 1, "unit": "ks", "group": None, "size": None},
        "reimbursement": "UHR1",  # návrh, hodnotu předvyplňuje číselník a lze ji změnit
        "max_reimbursement": None, "max_price": None, "max_copay": None,  # doplní číselník ZP (SÚKL), nevymýšlí se
        "needs_approval": False, "needs_dispensary_documents": False, "request_spec": None, "justification": None,
        "reviewer_opinion": None, "requisition_no": None, "approval_no": None, "signal_code_date": None,
        "device_reg_no": None,
        "patient": {"notify": None, "insurance_type": None},
        "diagnosis": {"code": None, "name": None},
        "issuer": {"name": None, "specialty": None, "workplace": None},
        "block_dispensary": False,  # „Pacient se vzdává práva na výběr výdejny“
        "attachments": [],
    }


def validate(doc: dict) -> list[str]:
    """Chyby formuláře (české věty jako v AMIS*HD; bez vyplnění povinných údajů nejde Uložit)."""
    errs: list[str] = []
    if doc.get("type") not in TYPES:
        errs.append("Typ pomůcky je povinný")
    item = doc.get("item") or {}
    if not item.get("code") and not item.get("kod_szp"):
        errs.append("Zdravotnický prostředek je povinný")
    if not item.get("name"):
        errs.append("Název zdravotnického prostředku je povinný")
    if int(item.get("qty") or 0) < 1:
        errs.append("Množství musí být alespoň 1")
    if doc.get("reimbursement") not in REIMBURSEMENT:
        errs.append("Úhrada je povinná")
    if not ((doc.get("diagnosis") or {}).get("code") or "").strip():
        errs.append("Diagnóza je povinná")
    if doc.get("needs_approval"):
        if not (doc.get("request_spec") or "").strip():
            errs.append("Specifikace požadavku je povinná")
        if not (doc.get("justification") or "").strip():
            errs.append("Zdůvodnění je povinné")
    try:
        issued, valid = date.fromisoformat(doc["issued_on"]), date.fromisoformat(doc["valid_until"])
        if valid < issued:
            errs.append("Platnost do nesmí být před datem vystavení")
        elif (valid - issued).days > MAX_VALIDITY_DAYS:
            errs.append("Platnost ePoukazu je nejvýše 1 rok")
    except (KeyError, ValueError, TypeError):
        errs.append("Datum vystavení a Platnost do jsou povinné")
    notify = (doc.get("patient") or {}).get("notify")
    if notify is not None and notify not in NOTIFY:
        errs.append("Notifikace může být SMS nebo EMAIL")
    return errs


# --- stavový automat

def on_issue(doc: dict) -> tuple[str, str]:
    """Akce Vystavit: (stav poukazu, stav schválení). Vystavit jde jen z Rozpracovaný (kontrola jinde)."""
    if doc.get("needs_approval"):
        return ("ceka_na_podklady" if doc.get("needs_dispensary_documents") else "predepsany"), "ke_schvaleni"
    return "predepsany", "nevyzaduje"


def doctor_action(state: str, approval: str | None, action: str) -> tuple[str, str | None]:
    """Akce předepisujícího lékaře → nový (stav, schválení). Nepřípustná akce = TransitionError."""
    if state in FINAL_STATES and action != "storno":
        raise TransitionError("final_state")
    if action == "storno":
        ok = (state == "rozpracovany") or (state == "predepsany" and approval == "nevyzaduje") \
            or (state == "ceka_na_podklady" and approval == "ke_schvaleni")
        if not ok:
            raise TransitionError("storno_not_allowed")
        return "zruseny", approval
    if action == "vyzadat_podklady":  # po dožádání ZP
        if approval != "dozadani_zp":
            raise TransitionError("not_requested_by_insurer")
        return "ceka_na_podklady", "ke_schvaleni"
    if action == "podklady_dodany":
        if state != "vydejna_dodala_podklady":
            raise TransitionError("dispensary_has_not_delivered")
        return "predepsany", "ke_schvaleni"
    if action in ("schvaleno_zp", "zamitnuto_zp"):  # pojišťovna jen sdělí, lékař stav nastaví ručně
        if approval not in ("ke_schvaleni", "prevzato_zp", "dozadani_zp"):
            raise TransitionError("not_in_approval")
        return state, "schvaleny" if action == "schvaleno_zp" else "zamitnuty"
    raise TransitionError("unknown_action")


def _dispensable(approval: str | None) -> bool:
    return approval in ("nevyzaduje", "schvaleny")


def external_event(state: str, approval: str | None, actor: str, event: str) -> tuple[str, str | None]:
    """Událost druhé strany (výdejna, zdravotní pojišťovna) → nový (stav, schválení), podle tabulky stavů v manuálu."""
    if state == "zruseny":
        raise TransitionError("cancelled")
    if actor == "zp":
        if event == "prevzato" and approval == "ke_schvaleni":
            return ("predepsany" if state == "ceka_na_podklady" else state), "prevzato_zp"
        if event in ("dozadani", "schvaleno", "zamitnuto") and approval == "prevzato_zp":
            return state, {"dozadani": "dozadani_zp", "schvaleno": "schvaleny", "zamitnuto": "zamitnuty"}[event]
        raise TransitionError("zp_event_not_allowed")
    if actor == "vydejna":
        if event == "podklady_pripravuji" and state == "ceka_na_podklady" and approval == "ke_schvaleni":
            return "pripravovane_podklady", approval
        if event == "podklady_dodala" and state == "pripravovane_podklady":
            return "vydejna_dodala_podklady", approval
        if event == "pripravuje" and state == "predepsany" and _dispensable(approval):
            return "pripravovany", approval
        if event == "castecne" and state in ("pripravovany", "castecne_vydany") and _dispensable(approval):
            return "castecne_vydany", approval
        if event == "plne" and state in ("pripravovany", "castecne_vydany") and _dispensable(approval):
            return "plne_vydany", approval
        if event == "nedokonceny" and state == "pripravovany" and _dispensable(approval):  # jen první výdej
            return "nedokonceny_vydej", approval
        raise TransitionError("dispensary_event_not_allowed")
    raise TransitionError("unknown_actor")


SIM_EVENTS = [("zp", "prevzato", "Pojišťovna převzala poukaz"), ("zp", "dozadani", "Pojišťovna dožaduje informace"),
              ("zp", "schvaleno", "Pojišťovna schválila"), ("zp", "zamitnuto", "Pojišťovna zamítla"),
              ("vydejna", "podklady_pripravuji", "Výdejna připravuje podklady"),
              ("vydejna", "podklady_dodala", "Výdejna dodala podklady"),
              ("vydejna", "pripravuje", "Výdejna připravuje prostředek"),
              ("vydejna", "castecne", "Výdejna vydala část"), ("vydejna", "plne", "Výdejna vydala vše"),
              ("vydejna", "nedokonceny", "Výdej nedokončen")]


def possible_events(state: str, approval: str | None) -> list[dict]:
    """Které události druhé strany jsou v tomto stavu možné (pro ovládání simulátoru)."""
    out = []
    for actor, event, label in SIM_EVENTS:
        try:
            external_event(state, approval, actor, event)
            out.append({"actor": actor, "event": event, "label": label})
        except TransitionError:
            pass
    return out


def available_actions(state: str, approval: str | None) -> list[str]:
    """Co smí lékař s poukazem právě udělat (pro tlačítka v UI)."""
    out = []
    if state == "rozpracovany":
        out += ["ulozit", "vystavit"]
    for a in ("storno", "vyzadat_podklady", "podklady_dodany", "schvaleno_zp", "zamitnuto_zp"):
        try:
            doctor_action(state, approval, a)
            out.append(a)
        except TransitionError:
            pass
    return out
