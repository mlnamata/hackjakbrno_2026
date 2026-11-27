"""load_fhir nad serverem, který se chová jako IRIS: search s > 1000 výsledky → 413 SearchTooCostly."""

import httpx

from app.config import get_settings
from app.fhir.client import FhirClient
from app.services import datastore


def bundle(resources: list[dict]) -> dict:
    return {"resourceType": "Bundle", "type": "searchset", "entry": [{"resource": r} for r in resources]}


def iris_like(request: httpx.Request) -> httpx.Response:
    path = request.url.path.removeprefix("/fhir/r4/")
    pats = [{"resourceType": "Patient", "id": p} for p in ("S001", "S002")]
    if path == "Patient":
        return httpx.Response(200, json=bundle(pats))
    if path.endswith("/$everything"):
        pid = path.split("/")[1]
        obs = {"resourceType": "Observation", "id": f"{pid}-x", "subject": {"reference": f"Patient/{pid}"},
               "code": {"coding": [{"code": "ess-total"}]}}
        return httpx.Response(200, json=bundle([{"resourceType": "Patient", "id": pid}, obs]))
    return httpx.Response(413, json={"resourceType": "OperationOutcome", "issue": [{"code": "too-costly"}]})


def test_load_fhir_works_with_iris_search_limit():
    client = FhirClient(get_settings(), transport=httpx.MockTransport(iris_like))
    data = datastore.group(datastore.load_fhir(client))
    assert sorted(data) == ["S001", "S002"]
    assert data["S002"]["Observation"][0]["id"] == "S002-x"
