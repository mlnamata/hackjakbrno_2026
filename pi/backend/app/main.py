"""SomnoFlow backend (FastAPI) – běží na Raspberry Pi. Kontrakty: docs/04_ARCHITEKTURA.md §5."""

from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.auth import require_token
from app.config import get_settings
from app.routers import (
    analytics,
    connectors,
    health,
    imports,
    kiosk,
    mdtcore,
    notifications,
    patients,
    reports,
    search,
    telemetry,
)

settings = get_settings()
app = FastAPI(title="SomnoFlow API", version=settings.app_version, docs_url="/api/docs",
              openapi_url="/api/openapi.json")
app.add_middleware(CORSMiddleware, allow_origins=settings.cors_list, allow_methods=["*"], allow_headers=["*"])

# Veřejné: jen health. Vše ostatní vyžaduje Bearer token (posílá ho proxy na Vercelu).
app.include_router(health.router, prefix="/api/v1")
protected = [Depends(require_token)]
app.include_router(kiosk.router, prefix="/api/v1", dependencies=protected)
app.include_router(mdtcore.router, prefix="/api/v1", dependencies=protected)
app.include_router(notifications.router, prefix="/api/v1", dependencies=protected)
app.include_router(connectors.router, prefix="/api/v1", dependencies=protected)
app.include_router(patients.router, prefix="/api/v1", dependencies=protected)
app.include_router(imports.router, prefix="/api/v1", dependencies=protected)
app.include_router(reports.router, prefix="/api/v1", dependencies=protected)
app.include_router(search.router, prefix="/api/v1", dependencies=protected)
app.include_router(analytics.router, prefix="/api/v1", dependencies=protected)
app.include_router(telemetry.router, prefix="/api/v1", dependencies=protected)
