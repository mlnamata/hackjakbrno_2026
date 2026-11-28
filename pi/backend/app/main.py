"""ClinicFlow backend (FastAPI) – běží na Raspberry Pi. Kontrakty: docs/04_ARCHITEKTURA.md §5."""

import asyncio
import contextlib
import logging

from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.auth import require_token
from app.config import get_settings
from app.fhir import migrate_legacy
from app.routers import (
    accounts,
    analytics,
    calendar,
    connectors,
    documents,
    email,
    epoukaz,
    folder,
    followup,
    health,
    imports,
    insurance,
    kiosk,
    mdtcore,
    messages,
    modules,
    notifications,
    orders,
    patient_portal,
    patients,
    precheck,
    products,
    psg,
    questionnaires,
    reports,
    search,
    studies,
    telemetry,
    visit_confirm,
)
from app.seed import demo_calendar, demo_psg, demo_state
from app.services import vector_search

settings = get_settings()
log = logging.getLogger("somnoflow.notify")


@contextlib.asynccontextmanager
async def lifespan(_: FastAPI):
    """Na pozadí pravidelně kontroluje nepoužívání PAP a posílá upozornění (SMS pacientovi, zpráva lékaři)."""
    async def migrate() -> None:
        """Pacientské záznamy ze starého SQLite do FHIR (#82). IRIS startuje déle než backend: zkouší každou minutu."""
        while True:
            try:
                moved = await asyncio.to_thread(migrate_legacy.migrate)
                if moved:
                    log.info("migrace do FHIR: %s", moved)
                if settings.demo_state_seed:  # provozní demo data (docs/31): až když FHIR běží
                    n = await asyncio.to_thread(demo_state.seed)
                    if n:
                        log.info("provozní demo data: %s", n)
                try:  # index podobných pacientů a zpráv předem, ať první dotaz v demu nečeká
                    log.info("vyhledávání: index připraven (%s)", await asyncio.to_thread(vector_search.warm_up))
                except Exception:  # noqa: BLE001 - index se jinak postaví při prvním dotazu
                    log.warning("předběžné sestavení indexu selhalo", exc_info=True)
                return
            except Exception:  # noqa: BLE001 - výpadek IRIS startu nebrání
                log.warning("migrace starých záznamů / demo data do FHIR zatím neprošly, zkusím za minutu",
                            exc_info=True)
                await asyncio.sleep(60)
    if settings.calendar_demo_seed:
        try:
            n = await asyncio.to_thread(demo_calendar.seed)
            if n:
                log.info("kalendář: naplněno %s demo termínů", n)
            n = await asyncio.to_thread(demo_psg.seed)  # protokoly technika k titraci (#81)
            if n:
                log.info("protokoly PSG: založeno %s demo protokolů", n)
        except Exception:  # noqa: BLE001 - kalendář nesmí zabránit startu
            log.exception("naplnění kalendáře selhalo")
    migration = asyncio.create_task(migrate())  # po kalendáři: demo potvrzení účasti se vztahují k jeho termínům
    task = None
    if settings.notify_autorun:
        async def loop() -> None:
            while True:
                try:
                    r = await asyncio.to_thread(notifications.dispatch_once)
                    if r["sent"] or r["doctor_messages"] or r["failed"]:
                        log.info("upozornění: SMS %s, lékaři %s, selhalo %s",
                                 r["sent"], len(r["doctor_messages"]), len(r["failed"]))
                except Exception:  # noqa: BLE001 - smyčka nesmí spadnout kvůli jedné chybě
                    log.exception("kontrola upozornění selhala")
                await asyncio.sleep(max(60, settings.notify_interval_min * 60))
        task = asyncio.create_task(loop())
    yield
    migration.cancel()
    if task:
        task.cancel()


app = FastAPI(title="ClinicFlow API", version=settings.app_version, docs_url="/api/docs",
              openapi_url="/api/openapi.json", lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=settings.cors_list, allow_methods=["*"], allow_headers=["*"])

# Veřejné: jen health. Vše ostatní vyžaduje Bearer token (posílá ho proxy na Vercelu).
app.include_router(health.router, prefix="/api/v1")
protected = [Depends(require_token)]
app.include_router(kiosk.router, prefix="/api/v1", dependencies=protected)
app.include_router(questionnaires.router, prefix="/api/v1", dependencies=protected)
app.include_router(precheck.router, prefix="/api/v1", dependencies=protected)
app.include_router(patient_portal.router, prefix="/api/v1", dependencies=protected)
app.include_router(products.router, prefix="/api/v1", dependencies=protected)
app.include_router(messages.router, prefix="/api/v1", dependencies=protected)
app.include_router(email.router, prefix="/api/v1", dependencies=protected)
app.include_router(psg.router, prefix="/api/v1", dependencies=protected)
app.include_router(calendar.router, prefix="/api/v1", dependencies=protected)
app.include_router(epoukaz.router, prefix="/api/v1", dependencies=protected)
app.include_router(mdtcore.router, prefix="/api/v1", dependencies=protected)
app.include_router(notifications.router, prefix="/api/v1", dependencies=protected)
app.include_router(connectors.router, prefix="/api/v1", dependencies=protected)
app.include_router(patients.router, prefix="/api/v1", dependencies=protected)
app.include_router(imports.router, prefix="/api/v1", dependencies=protected)
app.include_router(reports.router, prefix="/api/v1", dependencies=protected)
app.include_router(search.router, prefix="/api/v1", dependencies=protected)
app.include_router(analytics.router, prefix="/api/v1", dependencies=protected)
app.include_router(telemetry.router, prefix="/api/v1", dependencies=protected)
app.include_router(orders.router, prefix="/api/v1", dependencies=protected)
app.include_router(insurance.router, prefix="/api/v1", dependencies=protected)
app.include_router(accounts.router, prefix="/api/v1", dependencies=protected)
app.include_router(followup.router, prefix="/api/v1", dependencies=protected)
app.include_router(documents.router, prefix="/api/v1", dependencies=protected)
app.include_router(folder.router, prefix="/api/v1", dependencies=protected)
app.include_router(studies.router, prefix="/api/v1", dependencies=protected)
app.include_router(modules.router, prefix="/api/v1", dependencies=protected)
app.include_router(visit_confirm.router, prefix="/api/v1", dependencies=protected)
