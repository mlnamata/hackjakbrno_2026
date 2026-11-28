"""Konektor eRecept / ePoukaz (SÚKL), docs/25.

Pomůcky pro PAP (maska, filtry, hadice, zvlhčovač, přístroj) jsou zdravotnické prostředky: předepisují se poukazem
(ePoukaz), který jde do stejného centrálního úložiště SÚKL jako eRecept. Systém je proto napojený přes jedno rozhraní
`EPrescriptionConnector`, výběr za běhu podle `ERECEPT_PROVIDER`:

- `sim` (výchozí): poukaz se uloží do schránky simulátoru (`deliveries`, nis = "erecept-sim") a vrátí se
  identifikátor ve tvaru, jaký by vrátil SÚKL. Nic neodchází mimo systém.
- `sukl`: připravené místo pro skutečné napojení. Vyžaduje certifikát pro komunikaci se SÚKL, registraci
  pracoviště a předepisujícího a mapování položek na kódy číselníku zdravotnických prostředků (docs/25 §4).
  Dokud není nakonfigurováno, `send` vrátí srozumitelnou chybu a objednávka se neodešle.

Identita pacienta: ClinicFlow pracuje jen s pseudonymem. Skutečný poukaz potřebuje identifikaci pacienta a pojišťovnu;
ty doplní konektor až při odeslání z NIS (MPI), nikdy se neukládají do ClinicFlow ani do logu.
"""

from __future__ import annotations

import json
import secrets
from dataclasses import dataclass
from typing import Protocol

from app import store
from app.config import get_settings


@dataclass
class EPrescriptionResult:
    provider: str
    status: str  # sent | failed | not_configured
    external_id: str | None
    detail: str = ""


class EPrescriptionConnector(Protocol):
    name: str

    def send(self, document: dict) -> EPrescriptionResult: ...


class SimulatorConnector:
    """Simulátor SÚKL: uloží poukaz do schránky a vrátí identifikátor (12 znaků jako u eReceptu)."""

    name = "sim"

    def send(self, document: dict) -> EPrescriptionResult:
        external_id = "SIM" + secrets.token_hex(5).upper()[:9]
        payload = json.dumps({**document, "external_id": external_id}, ensure_ascii=False, indent=2)
        store.add_delivery("erecept-sim", document["patient"]["pseudonym"], "application/json", payload, "delivered")
        return EPrescriptionResult(self.name, "sent", external_id, "Simulace: nic neodešlo mimo systém.")


class SuklConnector:
    """Místo pro skutečné napojení na SÚKL. Bez konfigurace odmítne odeslat (žádná tichá simulace)."""

    name = "sukl"

    def send(self, document: dict) -> EPrescriptionResult:
        s = get_settings()
        missing = [k for k, v in (("ERECEPT_SUKL_URL", s.erecept_sukl_url), ("ERECEPT_CERT_PATH", s.erecept_cert_path),
                                  ("ERECEPT_WORKPLACE_ID", s.erecept_workplace_id)) if not v]
        if missing:
            return EPrescriptionResult(self.name, "not_configured", None,
                                       f"Napojení na SÚKL není nastavené (chybí {', '.join(missing)}), viz docs/25.")
        # Skutečné volání se doplní podle technické dokumentace SÚKL pro ePoukaz (docs/25 §4); záměrně neimplementováno
        # bez ověřeného rozhraní, aby systém nikdy neposlal neplatný poukaz.
        return EPrescriptionResult(self.name, "not_configured", None,
                                   "Klient SÚKL ještě není implementován, viz docs/25 §4.")


def get_connector() -> EPrescriptionConnector:
    return SuklConnector() if get_settings().erecept_provider == "sukl" else SimulatorConnector()
