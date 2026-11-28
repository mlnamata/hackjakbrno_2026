"""Testy oprav z auditu: XHTML v NIS-B, prázdné jednotky ve FHIR, Bearer RFC 9110, SQLite uzavírání spojení, paging."""

from __future__ import annotations

import os
import tempfile
import xml.etree.ElementTree as ET
from types import SimpleNamespace

import httpx
import pytest
from fastapi import HTTPException

from app import store
from app.auth import require_token
from app.config import Settings
from app.connectors.base import ClinicalReport
from app.connectors.nis_b_fhir import build_bundle
from app.fhir.client import FhirClient


def test_nis_b_escapes_xhtml_and_omits_empty_units():
    rep = ClinicalReport(
        report_id="S001-rep-1",
        patient_id="S001",
        patient_display="S001 · žena · 72 let",
        title="Zpráva z PG",
        authored="2026-11-27T10:00:00+00:00",
        author="MUDr. Test",
        sections=[{"key": "zaver", "title": "Závěr", "text": "AHI > 30/h, SpO2 < 90 % & rampa < 4 h"}],
        observations=[
            {"code": "ahi", "display": "AHI", "value": 38.8, "unit": "/h"},
            {"code": "raw-count", "display": "Počet", "value": 286, "unit": ""},
        ],
        text_mono="AHI 38.8",
    )
    bundle = build_bundle(rep)
    assert all(e["fullUrl"].startswith("https://") for e in bundle["entry"])
    comp = bundle["entry"][0]["resource"]
    div = comp["section"][0]["text"]["div"]
    # Musí být validní XML (dříve padalo na '<' a '&')
    parsed = ET.fromstring(div)
    assert "AHI > 30/h, SpO2 < 90 % & rampa < 4 h" in "".join(parsed.itertext())
    obs_no_unit = bundle["entry"][3]["resource"]
    assert "unit" not in obs_no_unit["valueQuantity"]


def test_require_token_rfc9110_and_fail_closed():
    req = lambda h: SimpleNamespace(headers={"authorization": h} if h is not None else {})  # noqa: E731
    s = Settings(api_token="secret-123")
    require_token(req("Bearer secret-123"), s)
    require_token(req("bearer secret-123"), s)
    with pytest.raises(HTTPException) as e1:
        require_token(req("secret-123"), s)  # bez Bearer prefixu nesmí projít
    assert e1.value.status_code == 401
    with pytest.raises(HTTPException) as e2:
        require_token(req("Bearer secret-123"), Settings(api_token=""))
    assert e2.value.status_code == 503


def test_sqlite_connections_are_closed_and_tempdir_deletable(monkeypatch):
    with tempfile.TemporaryDirectory() as tmp:
        db_file = os.path.join(tmp, "check.db")
        monkeypatch.setattr(store, "get_settings", lambda: Settings(db_path=db_file))
        store.set_setting("active_nis", "nis-b")
        assert store.get_setting("active_nis") == "nis-b"
        # Na Windows by otevřené sqlite3 spojení vyhodilo PermissionError při odchodu z TemporaryDirectory


def test_fhir_client_rewrites_localhost_next_link_in_docker():
    calls: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        calls.append(str(request.url))
        if "page=2" not in str(request.url):
            return httpx.Response(200, json={
                "resourceType": "Bundle",
                "entry": [{"resource": {"resourceType": "Patient", "id": "S001"}}],
                "link": [{"relation": "next", "url": "http://localhost:52773/fhir/r4/Patient?page=2"}],
            })
        return httpx.Response(200, json={
            "resourceType": "Bundle",
            "entry": [{"resource": {"resourceType": "Patient", "id": "S002"}}],
        })

    client = FhirClient(Settings(fhir_base_url="http://iris:52773/fhir/r4"), transport=httpx.MockTransport(handler))
    try:
        pats = client.search("Patient")
    finally:
        client.close()
    assert [p["id"] for p in pats] == ["S001", "S002"]
    assert calls[1].startswith("http://iris:52773/fhir/r4/Patient")
