"""Minimální FHIR R4 REST klient. Funguje proti IRIS for Health i HAPI (jen standardní REST).

Pravidla (docs/05_FHIR_MODEL.md):
- zápis vždy jako transaction Bundle s PUT Type/id (idempotentní, nic se neduplikuje),
- reference ve tvaru ResourceType/id,
- neznámé search parametry server může tiše ignorovat, proto filtry ověřuj v testech.
"""

from __future__ import annotations

from typing import Any

import httpx

from app.config import Settings, get_settings

FHIR_JSON = "application/fhir+json"


class FhirError(RuntimeError):
    def __init__(self, status: int, body: Any):
        super().__init__(f"FHIR {status}: {str(body)[:300]}")
        self.status = status
        self.body = body


class FhirClient:
    def __init__(self, settings: Settings | None = None, transport: httpx.BaseTransport | None = None,
                 timeout: float | None = None):
        s = settings or get_settings()
        auth = (s.fhir_user, s.fhir_password) if s.fhir_user else None
        self._client = httpx.Client(
            base_url=s.fhir_base_url.rstrip("/") + "/",
            auth=auth,
            timeout=timeout or s.fhir_timeout_s,
            headers={"Accept": FHIR_JSON, "Content-Type": FHIR_JSON},
            transport=transport,
        )

    def close(self) -> None:
        self._client.close()

    def _check(self, r: httpx.Response) -> Any:
        if r.status_code >= 400:
            try:
                body = r.json()
            except ValueError:
                body = r.text
            raise FhirError(r.status_code, body)
        return r.json() if r.content else None

    def metadata(self) -> dict:
        return self._check(self._client.get("metadata"))

    def read(self, rtype: str, rid: str) -> dict:
        return self._check(self._client.get(f"{rtype}/{rid}"))

    def put(self, resource: dict) -> dict:
        return self._check(self._client.put(f"{resource['resourceType']}/{resource['id']}", json=resource))

    def search(self, rtype: str, params: dict[str, Any] | None = None, max_pages: int = 20) -> list[dict]:
        """Vrátí resources ze všech stránek (sleduje link 'next')."""
        out: list[dict] = []
        bundle = self._check(self._client.get(rtype, params=params or {}))
        for _ in range(max_pages):
            out.extend(e["resource"] for e in bundle.get("entry", []) if "resource" in e)
            nxt = next((link["url"] for link in bundle.get("link", []) if link.get("relation") == "next"), None)
            if not nxt:
                break
            bundle = self._check(self._client.get(nxt))
        return out

    def transaction(self, resources: list[dict]) -> dict:
        bundle = {
            "resourceType": "Bundle",
            "type": "transaction",
            "entry": [
                {
                    "fullUrl": f"{r['resourceType']}/{r['id']}",
                    "resource": r,
                    "request": {"method": "PUT", "url": f"{r['resourceType']}/{r['id']}"},
                }
                for r in resources
            ],
        }
        return self._check(self._client.post("", json=bundle))


def fhir_available(client: FhirClient) -> bool:
    try:
        client.metadata()
        return True
    except (httpx.HTTPError, FhirError):
        return False
