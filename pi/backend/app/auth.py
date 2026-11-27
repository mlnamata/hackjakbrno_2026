"""Ověření sdíleného tokenu mezi Vercelem a Pi (hlavička Authorization: Bearer)."""

import hmac

from fastapi import Depends, HTTPException, Request, status

from app.config import Settings, get_settings


def require_token(request: Request, settings: Settings = Depends(get_settings)) -> None:
    if not settings.api_token:  # lokální vývoj
        return
    header = request.headers.get("authorization", "")
    token = header.removeprefix("Bearer ").strip()
    if not token or not hmac.compare_digest(token, settings.api_token):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="invalid_token")
