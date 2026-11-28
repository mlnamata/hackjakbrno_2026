"""FHIR zápis objednávky pomůcek: každá položka = DeviceRequest, objednávka sama = RequestGroup (záznam aplikace)."""

from __future__ import annotations

from app.fhir import records

CS_ITEM = "https://somnoflow.example.org/fhir/CodeSystem/pap-supply"


def item_requests(order: dict) -> list[dict]:
    """Každá položka = DeviceRequest `{order.id}-{code}`; potvrzené výstrahy v poznámce."""
    acks = "; ".join(f"{w['text']} (potvrzeno)" for w in order["warnings"]) or "bez výstrah"
    return [{"resourceType": "DeviceRequest", "id": f"{order['id']}-{i['code']}", "status": "active", "intent": "order",
             "codeCodeableConcept": {"coding": [{"system": CS_ITEM, "code": i["code"], "display": i["label"]}],
                                     "text": i["label"]},
             "subject": {"reference": f"Patient/{order['patient_id']}"}, "authoredOn": order["created_at"],
             "requester": {"display": order["created_by"]},
             "identifier": [{"system": "https://somnoflow.example.org/fhir/sid/epoukaz",
                             "value": order["external_id"]}],
             "parameter": [{"code": {"text": "počet"}, "valueQuantity": {"value": i["qty"]}}]
             + ([{"code": {"text": "velikost"}, "valueCodeableConcept": {"text": i["size"]}}] if i.get("size") else []),
             "note": [{"text": records.bmp(order["justification"])}, {"text": records.bmp(f"Výstrahy: {acks}")}]}
            for i in order["items"]]


def group(order: dict) -> dict:
    """Objednávka = RequestGroup odkazující na položky; v extension celý řádek objednávky."""
    res = {"resourceType": "RequestGroup", "id": records.fid(order["id"]), "status": "active", "intent": "order",
           "subject": {"reference": f"Patient/{order['patient_id']}"}, "authoredOn": order["created_at"],
           "action": [{"resource": {"reference": f"DeviceRequest/{order['id']}-{i['code']}"}}
                      for i in order["items"]]}
    return records.tag(res, "order", order)
