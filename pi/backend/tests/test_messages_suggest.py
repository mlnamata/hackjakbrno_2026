"""AI návrh odpovědi na zprávu pacienta (docs/28 §F2): do modelu jen pseudonym a texty zpráv."""

from fastapi.testclient import TestClient

from app.ai import draft
from app.main import app
from app.routers.kiosk import _display

c = TestClient(app, headers={"Authorization": "Bearer test-token"})


def _thread(pid: str = "S011") -> int:
    tok = c.get(f"/api/v1/patients/{pid}/app").json()["token"]
    return c.post(f"/api/v1/patient-app/{tok}/threads", json={"topic": "maska", "text": "Maska mi uniká."}).json()["id"]


def test_suggest_unavailable_without_model():
    r = c.post(f"/api/v1/threads/{_thread()}/suggest")
    assert r.status_code == 503 and r.json()["detail"] == "ai_unavailable"
    assert c.post("/api/v1/threads/999999/suggest").status_code == 404


def test_suggest_prompt_has_pseudonym_only(monkeypatch):
    seen: list[str] = []
    monkeypatch.setattr(draft, "model_name", lambda s=None: "test-model")
    monkeypatch.setattr(draft, "_gemini", lambda prompt, s: seen.append(prompt) or "Zkuste menší masku.")
    tid = _thread()
    r = c.post(f"/api/v1/threads/{tid}/suggest")
    assert r.status_code == 200 and r.json() == {"text": "Zkuste menší masku.", "ai": True}
    prompt = seen[0]
    display = _display("S011")
    assert display in prompt and "Maska mi uniká." in prompt
    for forbidden in ("rodné", "RČ", "@", "telefon"):
        assert forbidden not in prompt
    # nic se neuložilo: ve vlákně je jen zpráva pacienta
    assert len(c.get(f"/api/v1/threads/{tid}").json()["messages"]) == 1
    sent = c.post(f"/api/v1/threads/{tid}/messages", json={"text": "Zkuste menší masku.", "ai_suggested": True})
    assert sent.json()["messages"][-1]["ai_suggested"] is True
