"""Ověření sdíleného tokenu mezi Vercelem a Pi (hlavička Authorization: Bearer)."""

import hmac

from fastapi import Depends, HTTPException, Request, status

from app.config import Settings, get_settings


def require_token(request: Request, settings: Settings = Depends(get_settings)) -> None:
    if not settings.api_token:  # fail-closed: zapomenutý API_TOKEN na Pi nesmí otevřít celé API přes Funnel
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="api_token_not_configured")
    header = request.headers.get("authorization", "").strip()
    scheme, sep, raw_token = header.partition(" ")
    token = raw_token.strip() if sep and scheme.lower() == "bearer" else ""
    if not token or not hmac.compare_digest(token, settings.api_token):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="invalid_token")
