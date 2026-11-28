"""Provozní demo data ve stavové SQLite, aby šly funkce vyzkoušet jako v běžném provozu (docs/31).

Kalendář plní `demo_calendar`. Záznamy pacientů jdou do FHIR (#82) přes stejné builder funkce jako `store`,
zprávy a dotazníky před kontrolou do stavové SQLite. Tady doplníme, co v ostrém provozu vzniká postupně
a v syntetických FHIR datech chybí:
telefony se souhlasem se SMS, předpisy pomůcek z katalogu (výrobek a velikost: z nich portál nabízí „stejné jako
minule“), žádosti pacientů o pomůcky ve všech stavech, zprávy pacientů personálu, sdílené poznámky „Na kontrolu“,
deník, dotazníky před kontrolou a potvrzení účasti na termínech (SMS „OK“).

Všechno je vymyšlené a deterministické (stejný seed = stejná data). Telefony jsou z rozsahu +420 999 …, který
v ČR není přidělený, a ukládají se jen při SMS_PROVIDER=sim, aby demo nikdy neposlalo SMS skutečnému člověku.
Naplní se jednou (příznak v tabulce settings), další start nic nepřepíše.
"""

from __future__ import annotations

import random
from datetime import UTC, date, datetime, time, timedelta

from app import store
from app.config import get_settings
from app.domain import ess as ess_rules
from app.fhir import records
from app.routers import products
from app.services import datastore
from app.services.patient_view import PatientView

FLAG = "demo_state_seeded"
SEED = "somnoflow-state"

# poznámka pacienta k žádosti vždy odpovídá první žádané položce
REQUEST_NOTES = {"maska": [None, "maska začíná praskat u nosu", "ráno mám otlak na kořeni nosu, možná menší velikost"],
                 "filtry": [None, "filtr je šedý, vyměnil bych ho"], "hadice": [None, "hadice u přístroje netěsní"],
                 "zvlhcovac": [None, "zvlhčovač má prasklou komoru"]}
# hlavní demo pacienti (vzoroví S001, S002 a „příběh“ S011): mají vždy všechno, ať je předvedení úplné
FEATURED = ["S011", "S001", "S002"]
THREADS = [
    ("maska", "Dobrý den, maska mi v noci uniká a budí mě to. Mám ji víc utáhnout?", None),
    ("pristroj", "Přístroj ráno hlásí vysoký únik, ale maska sedí dobře. Je to v pořádku?",
     "Dobrý den, zkuste prosím po nasazení masky chvíli ležet na boku a dotáhnout horní pásky. Pokud to nepomůže, "
     "přineste masku na kontrolu, vyměníme polštářek."),
    ("termin", "Můžu si přesunout kontrolu o týden později? Budu na služební cestě.", None),
    ("vysetreni", "Jak dopadlo noční vyšetření? Kdy se dozvím výsledek?",
     "Dobrý den, výsledek probereme na kontrole, zprávu máte také v aplikaci v části Moje hodnoty."),
    ("jine", "Jedu na dovolenou do Chorvatska, potřebuji potvrzení pro letiště na přístroj?", None),
]
NOTES = [
    ("Poslední týden se budím s pocitem sucha v ústech.", True, True),
    ("Na kontrole se chci zeptat na cestování s přístrojem v letadle.", True, True),
    ("Odpoledne jsem pořád ospalý, i když přístroj používám každou noc.", True, True),
    ("Zkusil jsem jinou polohu spaní, únik je menší.", True, False),
    ("Manželka říká, že už nechrápu.", True, False),
]
DIARY = [("maska", "otlak od masky, polštářek povolil"), ("spatny_spanek", "špatně jsem spal kvůli horku"),
         ("cesta", "služební cesta, přístroj s sebou"), ("maska", "maska se v noci posouvá")]
PRECHECK_PROBLEMS = [[], ["sucho"], ["unik", "maska"], ["hluk"], ["tlak"]]


def _ts(now: datetime, days_ago: float) -> str:
    return (now - timedelta(days=days_ago)).isoformat(timespec="seconds")


def seed() -> dict:
    """Doplní provozní data. Vrací počty vložených záznamů (prázdný slovník = už bylo naplněno)."""
    if store.get_setting(FLAG):
        return {}
    data = datastore.snapshot()
    today = datastore.demo_today(data)
    # „teď“ podle hodin aplikace (CLOCK_TODAY), ať demo data nejsou z budoucnosti proti „Stav k …“
    now = min(datetime.now(UTC), datetime.combine(today, time(16, 0), tzinfo=UTC))
    views = {pid: PatientView(res, today) for pid, res in sorted(data.items())}
    pap = [pid for pid, v in views.items() if v.issued]
    pap = [p for p in FEATURED if p in pap] + [p for p in pap if p not in FEATURED]  # hlavní demo pacienti první
    products._seed()  # katalog pomůcek
    masks = [p for p in store.list_products() if p["category"] == "maska"]
    has_contact = {pid for pid in views if store.get_contact(pid)}  # před zámkem (store._lock není reentrantní)
    counts: dict[str, int] = {}

    def add(key: str, n: int = 1) -> None:
        counts[key] = counts.get(key, 0) + n

    fhir: list[dict] = []  # záznamy pacientů jdou do FHIR (#82) jednou transakcí, se zpětnými daty

    # 1) telefony se souhlasem (jen bez skutečné SMS brány)
    if get_settings().sms_provider == "sim":
        for i, pid in enumerate(views):
            rng = random.Random(f"{SEED}-{pid}-tel")
            if (pid in FEATURED or rng.random() < 0.8) and pid not in has_contact:
                phone = f"+420999{100000 + i * 137 % 900000:06d}"
                fhir.append(store._contact_resource({"patient_id": pid, "phone": phone,
                                                     "consent_at": _ts(now, rng.randint(20, 300)),
                                                     "consent_by": "sestra (demo)", "updated_at": _ts(now, 10)}))
                add("contacts")

    # 2) předpisy pomůcek z katalogu: při výdeji přístroje a u dlouhodobých pacientů po roce znovu
    for pid in pap:
        v = views[pid]
        rng = random.Random(f"{SEED}-{pid}-rx")
        mask = rng.choice(masks) if masks else None
        size = rng.choice(mask["sizes"]) if mask and mask["sizes"] else None
        since_issue = (today - v.issued).days
        for days_ago in [since_issue] + ([since_issue - 365] if since_issue > 400 else []):
            items = [{"product_id": "filtry-standard", "name": "Filtry do přístroje, 6 ks", "category": "filtry",
                      "size": None, "qty": 1},
                     {"product_id": "hadice-standard", "name": "Hadice 2 m", "category": "hadice", "size": None,
                      "qty": 1}]
            if mask:
                items.insert(0, {"product_id": mask["id"], "name": mask["name"], "category": "maska",
                                 "size": size, "qty": 1})
            fhir.append(store._rx_resource({"id": store.next_seq("prescription"), "patient_id": pid,
                                            "created_at": _ts(now, days_ago), "items": items, "request_id": None,
                                            "note": "výdej s přístrojem" if days_ago == since_issue
                                            else "roční výměna"}))
            add("prescriptions")

    # 3) žádosti pacientů o pomůcky: otevřené, připravené i vyřízené a zamítnuté (pro výpis za 30/90 dní)
    rng = random.Random(f"{SEED}-requests")
    for i, status in enumerate(["open"] * 6 + ["ready"] * 2 + ["done"] * 4 + ["rejected"]):
        pid = pap[i] if i < len(FEATURED) else pap[(i * 7 + 3) % len(pap)]
        comps = sorted(rng.sample(["maska", "filtry", "hadice", "zvlhcovac"], rng.choice([1, 1, 2])))
        if pid == "S011" and status == "open":
            comps = ["filtry", "maska"]
        days_ago = rng.uniform(0.1, 3) if status in ("open", "ready") else rng.uniform(8, 80)
        fhir.append(store._req_resource({
            "id": store.next_seq("component-request"), "patient_id": pid, "created_at": _ts(now, days_ago),
            "updated_at": _ts(now, max(0, days_ago - 1)), "components": comps,
            "note": "ráno mám otlak na kořeni nosu, možná menší velikost" if pid == "S011" and status == "open"
            else rng.choice(REQUEST_NOTES[comps[0]]),
            "status": status, "details": {c: {"same_as_last": rng.random() < 0.75, "last": None} for c in comps},
            "status_reason": "nárok vznikne až za 3 měsíce, ozvěte se prosím potom" if status == "rejected" else None}))
        add("component_requests")

    # 4) sdílené poznámky (část „Na kontrolu“) a 5) deník
    for i, (text, shared, for_visit) in enumerate(NOTES):
        pid = pap[i] if i < len(FEATURED) else pap[(i * 5 + 1) % len(pap)]
        fhir.append(store._note_resource({
            "id": store.next_seq("patient-note"), "patient_id": pid, "created_at": _ts(now, 2 + i),
            "updated_at": _ts(now, 2 + i), "note_date": (today - timedelta(days=2 + i)).isoformat(), "text": text,
            "shared": shared, "for_visit": for_visit, "deleted_at": None}))
        add("notes")
    for i, (kind, note) in enumerate(DIARY):
        pid = pap[i] if i < len(FEATURED) else pap[(i * 9 + 2) % len(pap)]
        d = today - timedelta(days=3 + i * 4)
        fhir.append(store._diary_resource({
            "id": store.next_seq("diary"), "patient_id": pid, "created_at": _ts(now, 3 + i * 4), "kind": kind,
            "date_from": d.isoformat(), "date_to": (d + timedelta(days=2)).isoformat() if kind == "cesta" else None,
            "note": note}))
        add("diary")
    # 6) odeslané dotazníky (ESS) za poslední 2 týdny: přehled „Nové dotazníky od pacientů“ ukáže skutečný provoz
    recent = sorted((o["effectiveDateTime"], pid, o["valueInteger"]) for pid, v in views.items() for o in v.ess
                    if (today - date.fromisoformat(o["effectiveDateTime"][:10])).days <= 14)
    devices = ["Tablet Ambulance 1", "Aplikace pacienta", "Telefon (QR kód)", "Tablet Ambulance 2"]
    for i, (when, pid, total) in enumerate(recent):
        fhir.append(store._kiosk_resource({
            "id": store.next_seq("kiosk-submission"), "token": f"demo-{pid}-{i}", "patient_id": pid,
            "submitted_at": when if "T" in when else f"{when}T09:00:00+00:00", "device": devices[i % len(devices)],
            "ess_total": total, "label": ess_rules._interpret(total)[1], "bmi": None, "stored": "fhir"}))
        add("kiosk_submissions")
    # 6b) vystavené ePoukazy v různých stavech (přehled ePoukazů, „Pouze změny“, schvalování pojišťovnou)
    from app.fhir import epoukaz as epoukaz_fhir
    from app.routers import epoukaz as epk_router

    EPK = [("maska", "plne_vydany", "nevyzaduje", 24, False), ("filtry", "plne_vydany", "nevyzaduje", 19, False),
           ("maska", "predepsany", "ke_schvaleni", 2, True), ("hadice", "pripravovany", "nevyzaduje", 1, True),
           ("zvlhcovac", "predepsany", "dozadani_zp", 4, True), ("maska", "castecne_vydany", "schvaleny", 6, False),
           ("filtry", "vydejna_dodala_podklady", "nevyzaduje", 3, True), ("hadice", "predepsany", "zamitnuty", 9, True)]
    others = [p for p in pap if p not in FEATURED]
    for i, (code, state, approval, days_ago, changed) in enumerate(EPK):
        pid = others[(i * 5 + 4) % len(others)]
        rng = random.Random(f"{SEED}-{pid}-epk-{i}")
        size = rng.choice(["S", "M", "L"]) if code == "maska" else None
        try:
            doc = epk_router.build_doc(pid, code, size=size, signed_by="MUDr. Demo")
        except Exception:  # noqa: BLE001 - položka pro pacienta nedává smysl: přeskočit
            continue
        when = now - timedelta(days=days_ago)
        doc["issued_on"] = when.date().isoformat()
        eid = store.next_seq("epoukaz")
        number = f"EP{when:%y%m%d}{eid:04d}"
        fhir.append(epoukaz_fhir.resource({
            "id": eid, "patient_id": pid, "created_at": when.isoformat(timespec="seconds"),
            "updated_at": (when + timedelta(days=min(days_ago, 1))).isoformat(timespec="seconds"),
            "issued_at": when.isoformat(timespec="seconds"), "number": number, "state": state, "approval": approval,
            "changed": changed, "order_id": None, "created_by": "MUDr. Demo", "doc": doc,
            "history": [{"at": when.isoformat(timespec="seconds"), "by": "MUDr. Demo",
                         "text": f"Vystaven, číslo {number}."}]}))
        add("epoukaz")

    # 7) zprávy pacientů personálu (část čeká na odpověď), vlákno = Task, zpráva = Communication (#82)
    for i, (topic, question, answer) in enumerate(THREADS):
        pid = pap[i] if i < len(FEATURED) else pap[(i * 11 + 5) % len(pap)]
        asked, tid = _ts(now, 0.2 + i * 0.7), store.next_seq("message-thread")
        msgs = [{"id": store.next_seq("message"), "thread_id": tid, "patient_id": pid, "author": "patient",
                 "author_label": None, "text": question, "image": None, "created_at": asked,
                 "read_at": asked if answer else None, "ai_suggested": 0}]
        if answer:
            msgs.append({"id": store.next_seq("message"), "thread_id": tid, "patient_id": pid, "author": "staff",
                         "author_label": "sestra Nováková", "text": answer, "image": None,
                         "created_at": _ts(now, 0.1 + i * 0.6), "read_at": None, "ai_suggested": 0})
        last = msgs[-1]
        fhir.extend(store._msg_resource(m) for m in msgs)
        fhir.append(store._thread_resource({
            "id": tid, "patient_id": pid, "topic": topic, "status": "answered" if answer else "open",
            "assigned_to": None, "created_at": asked, "updated_at": last["created_at"],
            "last": {"author": last["author"], "text": last["text"], "created_at": last["created_at"]},
            "unread_staff": 0 if answer else 1, "unread_patient": 1 if answer else 0}))
        add("threads")

    # 8) dotazníky před kontrolou u pacientů s kontrolou do 7 dní (asi dvě třetiny vyplní)
    for pid, v in views.items():
        nv = v.next_visit()
        if not nv or not 0 <= (date.fromisoformat(nv[:10]) - today).days <= 7:
            continue
        rng = random.Random(f"{SEED}-{pid}-pre")
        if rng.random() > 0.66:
            continue
        scores = [o["valueInteger"] for o in v.ess]
        fhir.append(store._precheck_basic({
            "id": store.next_seq("precheck"), "patient_id": pid, "submitted_at": _ts(now, rng.uniform(0.2, 2)),
            "visit_date": nv[:10], "payload": {"ess_total": scores[-1] if scores else None, "ess_label": None,
                                               "problems": rng.choice(PRECHECK_PROBLEMS), "components": [],
                                               "note": None}}))
        add("prechecks")
    if fhir:
        records.save(*fhir)  # výpadek IRIS = výjimka, seed se zkusí znovu (příznak se nezapíše)

    with store._lock, store.connect() as conn:
        conn.execute("INSERT OR REPLACE INTO settings(key,value) VALUES(?,?)", (FLAG, now.isoformat()))

    # 9) potvrzení účasti: žádosti odejdou (SMS jen do simulátoru) a část pacientů odpoví
    if get_settings().sms_provider == "sim":
        from app.routers import visit_confirm

        sent = visit_confirm.dispatch_confirmations(today)
        add("confirm_requests", len(sent))
        for i, s in enumerate(x for x in sent if x["status"] == "delivered"):
            reply = ["OK", "ok", None, "přijdu", None][i % 5]
            if reply and store.get_confirmation(s["appointment_id"]):
                c = store.get_confirmation(s["appointment_id"])
                store.set_confirmation(c["appt_id"], "confirmed" if visit_confirm.is_ok_reply(reply) else "unclear",
                                       reply)
                add("confirm_replies")
    return counts
