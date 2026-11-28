"""IRIS Vector Search (#47): podobní pacienti a hledání ve zprávách.

Engine `iris`: tabulky v IRIS SQL (stejná instance jako FHIR server), dotaz VECTOR_COSINE.
  SOMNO.ReportChunk(ID, PatientId, Source, Day, Txt, Embedding VECTOR(DOUBLE, n))   ← texty zpráv a závěrů
  SOMNO.PatientVector(PatientId, Features VECTOR(DOUBLE, 9))                        ← normalizované klinické rysy
Engine `python`: stejný výpočet v paměti (offline demo, testy, IRIS SQL nedostupné).
Data se indexují ze snímku FHIR (app/services/datastore.py) při prvním dotazu nebo přes POST /search/reindex.
"""

from __future__ import annotations

import base64
import threading

from app.ai import embeddings
from app.config import get_settings
from app.modules.registry import is_sleep_patient
from app.services import datastore
from app.services.patient_view import PatientView

# (název, střed, měřítko): z-skóre vůči typickému pacientovi spánkové ambulance (docs/05 §5, VoZP)
FEATURES = [("age", 60, 12), ("male", 0.5, 0.5), ("bmi", 31, 5), ("ahi_diag", 30, 18), ("ess_last", 10, 5),
            ("on_pap", 0.5, 0.5), ("adherence_30d_pct", 75, 25), ("ahi_residual", 2, 2), ("comorbidities", 1, 1)]
_lock = threading.Lock()
_reindex_lock = threading.Lock()
_indexed: dict = {"model": None}


def corpus(data: datastore.Grouped) -> list[dict]:
    out = []
    for pid, res in data.items():
        for d in res.get("DocumentReference", []):
            for c in d.get("content", []):
                att = c.get("attachment", {})
                if att.get("contentType", "").startswith("text/plain") and att.get("data"):
                    out.append({"id": d["id"], "patient_id": pid, "source": f"DocumentReference/{d['id']}",
                                "date": d.get("date", "")[:10], "title": d.get("description", "Zpráva"),
                                "text": base64.b64decode(att["data"]).decode("utf-8", "replace")})
        for r in res.get("DiagnosticReport", []):
            if r.get("conclusion"):
                out.append({"id": f"{r['id']}-concl", "patient_id": pid, "source": f"DiagnosticReport/{r['id']}",
                            "date": r.get("effectiveDateTime", "")[:10], "title": r["code"].get("text", "Vyšetření"),
                            "text": r["conclusion"]})
    return out


def features(view: PatientView) -> list[float]:
    d = view.detail()
    raw = {"age": d["age"], "male": 1.0 if d["sex"] == "male" else 0.0,
           "bmi": (d["anthropometry"] or {}).get("bmi"), "ahi_diag": d["ahi_diag"], "ess_last": d["ess_last"],
           "on_pap": 1.0 if d["on_pap"] else 0.0, "adherence_30d_pct": d["adherence_30d_pct"],
           "ahi_residual": d["ahi_residual"], "comorbidities": sum(1 for c in d["conditions"] if c["code"] != "G47.3")}
    return [0.0 if raw[k] is None else (raw[k] - mid) / scale for k, mid, scale in FEATURES]  # chybí = průměr


def _views(data: datastore.Grouped) -> dict[str, PatientView]:
    today = datastore.demo_today(data)
    return {pid: PatientView(res, today) for pid, res in data.items() if is_sleep_patient(res)}  # jen spánkový modul


def engine() -> str:
    s = get_settings()
    if s.vector_engine != "auto":
        return s.vector_engine
    return "iris" if s.data_source == "fhir" else "python"


# --- IRIS SQL -----------------------------------------------------------------------------------------------
def _connect():
    import iris  # intersystems-irispython; import až tady, aby backend běžel i bez IRIS SQL

    s = get_settings()
    return iris.connect(hostname=s.iris_sql_host, port=s.iris_sql_port, namespace=s.iris_namespace,
                        username=s.fhir_user, password=s.fhir_password, timeout=5000)


def _vec(v: list[float]) -> str:
    return ",".join(f"{x:.6f}" for x in v)


def reindex_iris(data: datastore.Grouped) -> dict:
    docs = corpus(data)
    vecs = embeddings.embed([f"{d['title']}. {d['text']}" for d in docs])
    dim = len(vecs[0]) if vecs else embeddings.MOCK_DIM
    views = _views(data)
    conn = _connect()
    cur = conn.cursor()
    try:
        cur.execute("DROP TABLE IF EXISTS SOMNO.ReportChunk")
        cur.execute(f"CREATE TABLE SOMNO.ReportChunk (ID VARCHAR(120) PRIMARY KEY, PatientId VARCHAR(20), "
                    f"Source VARCHAR(160), Day VARCHAR(10), Title VARCHAR(200), Txt VARCHAR(8000), "
                    f"Embedding VECTOR(DOUBLE, {int(dim)}))")
        cur.executemany(f"INSERT INTO SOMNO.ReportChunk (ID, PatientId, Source, Day, Title, Txt, Embedding) "
                        f"VALUES (?, ?, ?, ?, ?, ?, TO_VECTOR(?, DOUBLE, {int(dim)}))",
                        [[d["id"], d["patient_id"], d["source"], d["date"], d["title"][:200], d["text"][:8000],
                          _vec(v)] for d, v in zip(docs, vecs, strict=True)])
        cur.execute("DROP TABLE IF EXISTS SOMNO.PatientVector")
        cur.execute(f"CREATE TABLE SOMNO.PatientVector (PatientId VARCHAR(20) PRIMARY KEY, "
                    f"Features VECTOR(DOUBLE, {len(FEATURES)}))")
        cur.executemany(f"INSERT INTO SOMNO.PatientVector (PatientId, Features) "
                        f"VALUES (?, TO_VECTOR(?, DOUBLE, {len(FEATURES)}))",
                        [[pid, _vec(features(v))] for pid, v in views.items()])
    finally:
        cur.close()
        conn.close()
    with _lock:
        _indexed.update(model=embeddings.model_name(), dim=dim)
    return {"engine": "iris", "reports": len(docs), "patients": len(views), "model": embeddings.model_name(),
            "dim": dim}


def _ensure_iris(data: datastore.Grouped) -> None:
    # Jedna indexace naráz: dva souběžné první dotazy by si navzájem DROP/CREATE tabulek (IRIS SQL chyba -400).
    with _reindex_lock:
        with _lock:
            ok = _indexed["model"] == embeddings.model_name()
        if not ok:
            reindex_iris(data)


def _query(sql: str, params: list) -> list[tuple]:
    conn = _connect()
    cur = conn.cursor()
    try:
        cur.execute(sql, params)
        return cur.fetchall()
    finally:
        cur.close()
        conn.close()


# --- veřejné API ----------------------------------------------------------------------------------------------
def search_reports(q: str, top: int = 5) -> dict:
    data = datastore.snapshot()
    views = _views(data)
    qv = embeddings.embed([q])[0]
    eng = engine()
    if eng == "iris":
        _ensure_iris(data)
        rows = _query(f"SELECT TOP {int(top)} ID, PatientId, Source, Day, Title, Txt, "
                      f"VECTOR_COSINE(Embedding, TO_VECTOR(?, DOUBLE, {len(qv)})) AS score "
                      f"FROM SOMNO.ReportChunk ORDER BY score DESC", [_vec(qv)])
        hits = [{"id": r[0], "patient_id": r[1], "source": r[2], "date": r[3], "title": r[4], "text": r[5],
                 "score": float(r[6])} for r in rows]
    else:
        docs = corpus(data)
        vecs = embeddings.embed([f"{d['title']}. {d['text']}" for d in docs])
        hits = sorted(({**d, "score": embeddings.cosine(qv, v)} for d, v in zip(docs, vecs, strict=True)),
                      key=lambda h: -h["score"])[:top]
    for h in hits:
        pid = h["patient_id"]
        h["patient_display"] = views[pid].display if pid in views else (
            PatientView(data[pid], datastore.demo_today(data)).display if pid in data else pid)
        h["score"] = round(h["score"], 4)
    return {"engine": eng, "model": embeddings.model_name(), "query": q, "results": hits}


def similar_patients(patient_id: str, top: int = 5) -> dict | None:
    data = datastore.snapshot()
    views = _views(data)
    if patient_id not in views:
        return None
    eng = engine()
    me = features(views[patient_id])
    if eng == "iris":
        _ensure_iris(data)
        rows = _query(f"SELECT TOP {int(top)} PatientId, VECTOR_COSINE(Features, TO_VECTOR(?, DOUBLE, {len(me)})) "
                      f"AS score FROM SOMNO.PatientVector WHERE PatientId <> ? ORDER BY score DESC",
                      [_vec(me), patient_id])
        scored = [(r[0], float(r[1])) for r in rows]
    else:
        scored = sorted(((pid, embeddings.cosine(me, features(v))) for pid, v in views.items() if pid != patient_id),
                        key=lambda x: -x[1])[:top]
    out = []
    for pid, score in scored:
        r = views[pid].row()
        out.append({"patient_id": pid, "patient_display": r["display"], "score": round(score, 4),
                    "severity": r["severity"], "ahi_diag": r["ahi_diag"], "age": r["age"], "on_pap": r["on_pap"],
                    "adherence_30d_pct": r["adherence_30d_pct"], "adherence_category": r["adherence_category"],
                    "ahi_residual": r["ahi_residual"]})
    return {"engine": eng, "patient_id": patient_id, "features": [f[0] for f in FEATURES], "results": out}


def warm_up() -> str:
    """Postaví index předem (po startu backendu), aby první „Podobní pacienti“ při předvedení nečekali ~10 s."""
    eng = engine()
    if eng == "iris":
        _ensure_iris(datastore.snapshot())
    return eng


def reindex() -> dict:
    data = datastore.snapshot(force=True)
    if engine() == "iris":
        with _reindex_lock:
            return reindex_iris(data)
    return {"engine": "python", "reports": len(corpus(data)), "patients": len(_views(data)),
            "model": embeddings.model_name()}
