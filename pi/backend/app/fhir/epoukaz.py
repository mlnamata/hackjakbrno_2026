"""FHIR DeviceRequest z ePoukazu: je to zároveň záznam aplikace (kind `epoukaz`, řádek v extension)."""

from __future__ import annotations

from app.domain import epoukaz as dom
from app.fhir import records

CS_ITEM = "https://somnoflow.example.org/fhir/CodeSystem/pap-supply"
SID = "https://somnoflow.example.org/fhir/sid/epoukaz"
ID_SYSTEM = records.TAG_SYSTEM + "/epoukaz"  # identifier s číslem záznamu: podle něj se poukaz hledá


def resource(e: dict) -> dict:
    """DeviceRequest `{pid}-epk-{id}` podle stavu poukazu; `e` je řádek ze store.py."""
    d = e["doc"]
    status = {"rozpracovany": "draft", "zruseny": "revoked", "plne_vydany": "completed"}.get(e["state"], "active")
    if e["approval"] == "zamitnuty":
        status = "revoked"
    item = d["item"]
    res = {"resourceType": "DeviceRequest", "id": f"{e['patient_id']}-epk-{e['id']}", "status": status,
           "intent": "order",
           "codeCodeableConcept": {"coding": [{"system": CS_ITEM, "code": item.get("code") or "?",
                                               "display": records.bmp(item.get("name")) or ""}],
                                   "text": records.bmp(item.get("name")) or ""},
           "subject": {"reference": f"Patient/{e['patient_id']}"}, "authoredOn": e["issued_at"] or e["created_at"],
           "requester": {"display": records.bmp((d.get("issuer") or {}).get("name") or e["created_by"] or "personál")},
           "identifier": [{"system": ID_SYSTEM, "value": str(e["id"])}]
           + ([{"system": SID, "value": e["number"]}] if e["number"] else []),
           "parameter": [{"code": {"text": "počet"}, "valueQuantity": {"value": item.get("qty") or 1}},
                         {"code": {"text": "stav ePoukazu"}, "valueCodeableConcept": {"text": dom.STATES[e["state"]]}}]
           + ([{"code": {"text": "stav schválení"},
                "valueCodeableConcept": {"text": dom.APPROVALS[e["approval"]]}}] if e["approval"] else [])
           + ([{"code": {"text": "velikost"}, "valueCodeableConcept": {"text": item["size"]}}]
              if item.get("size") else []),
           "note": [{"text": records.bmp(t)} for t in (d.get("justification"), d.get("note")) if t]}
    return records.tag(res, "epoukaz", e)
