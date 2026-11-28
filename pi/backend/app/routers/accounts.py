"""Účty personálu, které spravuje správce (docs/27).

Web na Vercelu nemá trvalé úložiště, proto účty žijí v databázi stavu na Pi. Hesla se ukládají jen jako hash
(scrypt se solí); API je nikdy nevrací. Přístup: jen přes server webu s tokenem (BACKEND_TOKEN); stránky a API
správy smí v proxy jen role „admin“. Ověření hesla (`/accounts/verify`) volá jen přihlašovací route webu.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import secrets
from typing import Literal

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from app import store

router = APIRouter(tags=["accounts"])
Role = Literal["admin", "doctor", "nurse"]
USERNAME = r"^[a-z0-9][a-z0-9_-]{1,31}$"
N, R, P = 2**14, 8, 1  # scrypt: ~16 MB, desítky ms na ověření


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    dk = hashlib.scrypt(password.encode(), salt=salt, n=N, r=R, p=P, dklen=32)
    return "scrypt$" + base64.b64encode(salt).decode() + "$" + base64.b64encode(dk).decode()


def check_password(password: str, stored: str) -> bool:
    try:
        _, salt, dk = stored.split("$")
        got = hashlib.scrypt(password.encode(), salt=base64.b64decode(salt), n=N, r=R, p=P, dklen=32)
        return hmac.compare_digest(got, base64.b64decode(dk))
    except (ValueError, TypeError):
        return False


def _out(a: dict) -> dict:
    return {k: a[k] for k in ("username", "label", "role", "active", "created_at", "updated_at")}


class AccountIn(BaseModel):
    username: str = Field(pattern=USERNAME)
    label: str = Field(min_length=1, max_length=80)
    role: Role
    password: str = Field(min_length=8, max_length=200)


class AccountPatch(BaseModel):
    label: str | None = Field(default=None, min_length=1, max_length=80)
    role: Role | None = None
    active: bool | None = None
    password: str | None = Field(default=None, min_length=8, max_length=200)


@router.get("/accounts")
def list_accounts() -> list[dict]:
    return [_out(a) for a in store.list_accounts()]


@router.post("/accounts")
def create_account(body: AccountIn) -> dict:
    if store.get_account(body.username):
        raise HTTPException(409, "username_taken")
    store.add_account(body.username, body.label.strip(), body.role, hash_password(body.password))
    return _out(store.get_account(body.username))


@router.put("/accounts/{username}")
def update_account(username: str, body: AccountPatch) -> dict:
    a = store.get_account(username)
    if not a:
        raise HTTPException(404, "unknown_account")
    # zamknout se správa nemůže: správce z prostředí webu (ADMIN_PASSWORD, jméno „admin“) existuje vždy
    store.update_account(username, label=body.label.strip() if body.label else None, role=body.role,
                         active=body.active, pw_hash=hash_password(body.password) if body.password else None)
    return _out(store.get_account(username))


@router.delete("/accounts/{username}")
def delete_account(username: str) -> dict:
    if not store.delete_account(username):
        raise HTTPException(404, "unknown_account")
    return {"deleted": username}


class VerifyIn(BaseModel):
    username: str
    password: str


@router.post("/accounts/verify")
def verify(body: VerifyIn) -> dict:
    """Ověření při přihlášení (volá jen server webu). Neaktivní účet se nepřihlásí."""
    a = store.get_account(body.username.strip().lower())
    if not a or not a["active"] or not check_password(body.password, a["pw_hash"]):
        raise HTTPException(401, "bad_credentials")
    return _out(a)
