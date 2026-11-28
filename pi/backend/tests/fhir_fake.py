"""Falešný FHIR server pro testy (httpx.MockTransport): PUT, GET, DELETE, transaction, search.

Search zná jen parametry ověřené na IRIS (docs/05). Neznámý parametr = 400, aby kód v testech nepoužil něco,
co by IRIS v provozu ignoroval nebo odmítl. Řetězce mimo BMP odmítá stejně jako IRIS.
"""

from __future__ import annotations

import json
import re

import httpx

_NON_BMP = re.compile("[\U00010000-\U0010FFFF]")
_PARAMS = {"_tag", "patient", "subject", "status", "_count", "identifier", "date"}


def _refs(r: dict) -> set[str]:
    out = {(r.get(k) or {}).get("reference") for k in ("subject", "patient", "for")}
    out |= {(p.get("actor") or {}).get("reference") for p in r.get("participant", [])}
    return {x for x in out if x}


def _match(r: dict, key: str, val: str) -> bool:
    if key == "_tag":
        system, _, code = val.rpartition("|")
        return any(t.get("code") == code and (not system or t.get("system") == system)
                   for t in r.get("meta", {}).get("tag", []))
    if key in ("patient", "subject"):
        return val in _refs(r)
    if key == "status":
        return r.get("status") in val.split(",")
    if key == "identifier":
        system, _, value = val.rpartition("|")
        return any(i.get("value") == value and (not system or i.get("system") == system)
                   for i in r.get("identifier", []))
    if key == "date":  # jen Appointment.start s prefixy ge/gt/le/lt (IRIS je podporuje)
        op, d = (val[:2], val[2:]) if val[:2] in ("ge", "gt", "le", "lt") else ("eq", val)
        start = (r.get("start") or "")[:len(d)]
        return {"ge": start >= d, "gt": start > d, "le": start <= d, "lt": start < d, "eq": start == d}[op]
    return True


class FakeFhir(httpx.MockTransport):
    def __init__(self) -> None:
        self.db: dict[tuple[str, str], dict] = {}
        self.down = False  # True = simulace výpadku IRIS
        super().__init__(self._handle)

    def _put(self, r: dict) -> dict:
        if _NON_BMP.search(json.dumps(r, ensure_ascii=False)):
            raise ValueError("non-BMP")
        self.db[(r["resourceType"], r["id"])] = json.loads(json.dumps(r))
        return r

    def _handle(self, req: httpx.Request) -> httpx.Response:
        if self.down:
            raise httpx.ConnectError("fake FHIR down", request=req)
        parts = [p for p in req.url.path.split("/") if p][2:]  # /fhir/r4/...
        try:
            if req.method == "POST" and not parts:
                for e in json.loads(req.content)["entry"]:
                    self._put(e["resource"])
                return httpx.Response(200, json={"resourceType": "Bundle", "type": "transaction-response"})
            if req.method == "PUT" and len(parts) == 2:
                return httpx.Response(200, json=self._put(json.loads(req.content)))
        except ValueError:
            return httpx.Response(400, json={"resourceType": "OperationOutcome", "issue": [{"code": "invalid"}]})
        if req.method == "DELETE" and len(parts) == 2:
            self.db.pop((parts[0], parts[1]), None)
            return httpx.Response(204)
        if req.method == "GET" and len(parts) == 2:
            r = self.db.get((parts[0], parts[1]))
            return httpx.Response(200, json=r) if r else httpx.Response(404, json={"resourceType": "OperationOutcome"})
        if req.method == "GET" and len(parts) == 1:
            params = list(req.url.params.multi_items())
            bad = [k for k, _ in params if k not in _PARAMS]
            if bad:
                return httpx.Response(400, json={"resourceType": "OperationOutcome", "issue": [{"diagnostics": bad}]})
            hits = [r for (t, _), r in self.db.items()
                    if t == parts[0] and all(_match(r, k, v) for k, v in params if k != "_count")]
            return httpx.Response(200, json={"resourceType": "Bundle", "type": "searchset", "total": len(hits),
                                             "entry": [{"resource": r} for r in hits]})
        return httpx.Response(400, json={"resourceType": "OperationOutcome"})
