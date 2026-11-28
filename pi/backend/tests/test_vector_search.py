"""#47: hledání ve zprávách a podobní pacienti (engine python nad syntetickými bundly; IRIS SQL ověřeno živě)."""

from fastapi.testclient import TestClient

from app.ai import embeddings
from app.main import app

client = TestClient(app)
AUTH = {"Authorization": "Bearer test-token"}


def test_mock_embedding_is_deterministic_and_lexical():
    a, b, c = embeddings.embed(["Vysoký únik u masky", "vysoké úniky kolem masky", "dobrá adherence k terapii"])
    assert a == embeddings.embed(["Vysoký únik u masky"])[0] and len(a) == embeddings.MOCK_DIM
    assert embeddings.cosine(a, b) > 0.6 > embeddings.cosine(a, c)
    assert embeddings.tokens("Maska, masky, masku") == ["mask", "mask", "mask"]


def test_report_search_finds_leaky_patients():
    r = client.get("/api/v1/search/reports", params={"q": "vysoký únik maska", "top": 3}, headers=AUTH)
    assert r.status_code == 200
    body = r.json()
    assert body["engine"] == "python" and body["model"] == embeddings.MOCK_MODEL
    top2 = {h["patient_id"] for h in body["results"][:2]}
    assert top2 == {"S016", "S017"}, body["results"]
    h = body["results"][0]
    assert h["source"].startswith("DocumentReference/") and "·" in h["patient_display"] and h["score"] > 0
    assert "Hrubá" not in r.text and "545301" not in r.text  # jen pseudonym


def test_similar_patients():
    body = client.get("/api/v1/search/similar", params={"patient_id": "S001"}, headers=AUTH).json()
    res = body["results"]
    assert len(res) == 5 and all(x["patient_id"] != "S001" for x in res)
    assert [x["score"] for x in res] == sorted((x["score"] for x in res), reverse=True)
    assert "ahi_diag" in body["features"]
    assert client.get("/api/v1/search/similar", params={"patient_id": "S999"}, headers=AUTH).status_code == 404


def test_reindex_python_engine():
    body = client.post("/api/v1/search/reindex", headers=AUTH).json()
    assert body["engine"] == "python" and body["reports"] > 100 and body["patients"] == 62


def test_concurrent_first_queries_index_once(monkeypatch):
    """Dva souběžné první dotazy (React dev, dva lékaři) nesmí spustit indexaci IRIS dvakrát naráz."""
    import threading
    import time

    from app.services import vector_search as vs

    running, calls = [0], []

    def fake_reindex(data):
        running[0] += 1
        calls.append(running[0])
        time.sleep(0.05)
        vs._indexed["model"] = vs.embeddings.model_name()
        running[0] -= 1

    monkeypatch.setattr(vs, "reindex_iris", fake_reindex)
    monkeypatch.setitem(vs._indexed, "model", None)
    threads = [threading.Thread(target=vs._ensure_iris, args=({},)) for _ in range(4)]
    for th in threads:
        th.start()
    for th in threads:
        th.join()
    assert calls == [1]  # jedna indexace, nikdy dvě souběžně
