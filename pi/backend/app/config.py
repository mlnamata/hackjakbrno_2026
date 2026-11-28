"""Konfigurace z prostředí (pi/deploy/.env). Žádné tajné hodnoty v kódu."""

from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    app_version: str = "0.1.0"
    # Sdílený token s Vercelem (web BACKEND_TOKEN). Prázdný = chráněné routy vrací 503 (lokálně: cp .env.example .env).
    api_token: str = ""
    cors_origins: str = "http://localhost:3000"

    # FHIR server: IRIS for Health (výchozí) nebo HAPI (fallback). Jen standardní FHIR REST.
    fhir_base_url: str = "http://iris:52773/fhir/r4"
    fhir_user: str = ""
    fhir_password: str = ""
    fhir_timeout_s: float = 15.0

    # Zdroj klinických dat pro čtení: fhir (výchozí) | bundles (offline demo, testy: BUNDLES_DIR).
    data_source: str = "fhir"
    bundles_dir: str = "../../data/synthetic/bundles"
    snapshot_ttl_s: float = 20.0
    # „Dnešek“ pro výpočty adherence a varování (YYYY-MM-DD). Prázdné = den po poslední noci v datech.
    clock_today: str = ""

    # IRIS SQL pro Vector Search (#47): stejná instance jako FHIR, port 1972 jen uvnitř sítě docker.
    # vector_engine: auto (iris při DATA_SOURCE=fhir, jinak python) | iris | python
    vector_engine: str = "auto"
    iris_sql_host: str = "iris"
    iris_sql_port: int = 1972
    iris_namespace: str = "FHIRSERVER"

    # Most do MDTcore (docs/07 §3): prázdná URL = simulátor. Párování pseudonymů „S001:P03,…“.
    mdtcore_fhir_url: str = ""
    mdtcore_fhir_user: str = ""
    mdtcore_fhir_password: str = ""
    mdtcore_patient_map: str = "S001:P03,S002:P07"

    # Telemetrie 25268 (#44): období, ve kterém se výkon nevykazuje znovu. NEOVĚŘENO, docs/05 §4.9.
    telemetry_period_days: int = 90

    # Stav aplikace (kiosk tokeny, outbox, doručenky, nastavení konektorů). Klinická data jen ve FHIR.
    db_path: str = "/data/somnoflow.db"

    # Upozornění na nepoužívání PAP (docs/19): po N nocích SMS pacientovi, po M nocích zpráva lékaři.
    notify_patient_days: int = 3
    notify_doctor_days: int = 5
    demo_app_tokens: bool = True  # odkazy aplikace „demo-Sxxx“ bez přihlášení; v provozu s reálnými daty vypnout
    demo_state_seed: bool = True  # při startu doplní provozní demo data (telefony, předpisy, žádosti, zprávy…), docs/31
    calendar_demo_seed: bool = True   # při startu naplní prázdný kalendář demo termíny (docs/26 §6)
    notify_autorun: bool = True       # na pozadí kontroluje každých notify_interval_min minut
    notify_interval_min: int = 60
    # SMS: sim = jen záznam do logu (demo), webhook = HTTP brána (POST JSON, Bearer token), viz app/services/sms.py
    sms_provider: str = "sim"
    sms_webhook_url: str = ""
    sms_webhook_token: str = ""
    sms_sender: str = "ClinicFlow"
    # E-mail pacientovi (docs/28 §F3): log = jen záznam (demo), smtp = SMTP server, webhook = HTTP brána (POST JSON)
    email_provider: str = "log"
    smtp_host: str = ""
    smtp_port: int = 587
    smtp_user: str = ""
    smtp_password: str = ""
    email_from: str = "ClinicFlow <noreply@somnoflow.local>"
    email_webhook_url: str = ""
    email_webhook_token: str = ""
    ambulance_phone: str = ""         # uvede se v textu SMS pacientovi
    doctor_notify_phone: str = ""     # volitelně: zpráva lékaři i jako SMS (E.164)

    # Předkontrolní dotazník (docs/22): upozornění pacientovi N dní před kontrolou, odkaz ve SMS začíná touto adresou
    precheck_notify_days: int = 2
    # Průběžný dotazník mezi kontrolami (docs/29): SMS s odkazem každých N dní od začátku PAP, 0 = vypnuto
    followup_interval_days: int = 90
    # Přihlášení pacienta přes Identitu občana (NIA). Zatím jen simulace: ověření se nahrazuje zadaným RČ,
    # proto jen se syntetickými daty. V produkci místo simulace skutečné NIA (SAML/OIDC), docs/04 §5.2.
    nia_simulation: bool = True
    # eRecept / ePoukaz (docs/25): sim = schránka simulátoru, sukl = skutečné napojení (certifikát, registrace)
    erecept_provider: str = "sim"
    erecept_sukl_url: str = ""
    erecept_cert_path: str = ""
    erecept_workplace_id: str = ""
    # SMS připomenutí kontroly: kolik dní předem (čárkou oddělené), prázdné = vypnuto (docs/19)
    visit_reminder_days: str = "3,1"
    visit_confirm_days: int = 4  # SMS s žádostí o potvrzení účasti odpovědí „OK“ (0 = vypnuto)
    public_base_url: str = ""         # např. https://somnoflow.reachout.cz, bez ní se SMS s odkazem neposílá

    # Aktivní NIS konektor: nis-a (AMIS-like, HL7 v2) | nis-b (FHIR-native). Přepíná se i za běhu přes API.
    active_nis: str = "nis-a"
    # NIS-A přes MLLP (HL7 v2): prázdný host = jen simulovaná schránka. Při výpadku spojení zpráva zůstane ve schránce.
    nis_a_mllp_host: str = ""
    nis_a_mllp_port: int = 2575
    nis_b_fhir_url: str = ""  # prázdné = simulátor uvnitř backendu

    # AI (volitelné): mock | gemini (rozhodnutí týmu) | anthropic. Jen syntetická / fiktivní data.
    # ID modelu jen v env (AI_MODEL, AI_EMBED_MODEL), nehardcodovat. Klíč dodá tým (GEMINI_API_KEY).
    ai_provider: str = "mock"
    ai_model: str = ""
    ai_embed_model: str = ""
    gemini_api_key: str = ""

    @property
    def cors_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
