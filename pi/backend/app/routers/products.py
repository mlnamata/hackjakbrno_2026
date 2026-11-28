"""Pomůcky a komponenty: katalog výrobků s obrázky a předepisování pacientovi (sestra i lékař).

- Katalog (`/products`): výrobky podle kategorie (maska, filtry, hadice, zvlhčovač, jiné) s velikostmi.
  Obrázky nahrávají sami lékaři a sestry (`POST /products/{id}/image`, PNG / JPEG / WEBP do 2 MB),
  ukládají se vedle databáze stavu.
- Předpis (`POST /patients/{id}/prescriptions`): vybrané výrobky, velikost, počet. Nárok na komponentu počítá
  deterministický kód (`component_entitlements`); předepsat jde i bez nároku, předpis to vyznačí. Když předpis vyřizuje
  žádost pacienta z mobilní aplikace, žádost se označí „připraveno k vyzvednutí“.
"""

from __future__ import annotations

import re
import secrets
import tempfile
import unicodedata
from pathlib import Path
from typing import Literal

from fastapi import APIRouter, File, HTTPException, UploadFile
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field

from app import store
from app.config import get_settings
from app.domain import orders as rules
from app.services import datastore
from app.services import email as mail
from app.services.patient_view import PatientView

router = APIRouter(tags=["products"])

Category = Literal["maska", "filtry", "hadice", "zvlhcovac", "jine"]
CATEGORY_LABEL = {"maska": "Masky", "filtry": "Filtry", "hadice": "Hadice", "zvlhcovac": "Zvlhčovače",
                  "jine": "Ostatní"}
IMAGE_TYPES = {b"\x89PNG": ("png", "image/png"), b"\xff\xd8\xff": ("jpg", "image/jpeg"),
               b"RIFF": ("webp", "image/webp")}
MAX_IMAGE = 2 * 1024 * 1024

# Výchozí katalog (obrázky doplní personál). Jen příklady běžných výrobků, ambulance si ho upraví.
SEED = [
    ("maska-nosni-m", "maska", "Nosní maska", "ResMed", ["S", "M", "L"], "pro dýchání nosem"),
    ("maska-celoobliceova", "maska", "Celoobličejová (oronazální) maska", "ResMed", ["S", "M", "L"],
     "při dýchání ústy"),
    ("maska-podnosni", "maska", "Podnosní polštářky (nasal pillows)", "Löwenstein", ["S", "M", "L"],
     "minimální kontakt s obličejem"),
    ("filtry-standard", "filtry", "Filtry do přístroje, 6 ks", None, [], "výměna podle návodu výrobce"),
    ("hadice-standard", "hadice", "Hadice 2 m", None, [], ""),
    ("hadice-vyhrivana", "hadice", "Vyhřívaná hadice", None, [], "proti kondenzaci vody"),
    ("zvlhcovac", "zvlhcovac", "Komora zvlhčovače", None, [], ""),
]


def _seed() -> None:
    if not store.list_products(include_inactive=True):
        for pid, cat, name, man, sizes, note in SEED:
            store.upsert_product({"id": pid, "category": cat, "name": name, "manufacturer": man, "sizes": sizes,
                                  "note": note or None})


def _images_dir() -> Path:
    db = get_settings().db_path
    base = Path(tempfile.gettempdir()) if db == ":memory:" else Path(db).parent
    d = base / "product-images"
    d.mkdir(parents=True, exist_ok=True)
    return d


def _out(p: dict) -> dict:
    return {**p, "category_label": CATEGORY_LABEL.get(p["category"], p["category"]),
            "image_url": f"/api/v1/products/{p['id']}/image?v={p['updated_at']}" if p.get("image") else None}


@router.get("/products")
def list_products(include_inactive: bool = False) -> list[dict]:
    _seed()
    return [_out(p) for p in store.list_products(include_inactive)]


class ProductIn(BaseModel):
    category: Category
    name: str = Field(min_length=2, max_length=80)
    manufacturer: str | None = Field(default=None, max_length=60)
    sizes: list[str] = Field(default_factory=list, max_length=8)
    note: str | None = Field(default=None, max_length=200)
    active: bool = True


@router.post("/products")
def create_product(body: ProductIn) -> dict:
    # Testovací → testovaci
    ascii_name = unicodedata.normalize("NFKD", body.name).encode("ascii", "ignore").decode().lower()
    slug = re.sub(r"[^a-z0-9]+", "-", ascii_name).strip("-")[:30] or "vyrobek"
    pid = f"{body.category}-{slug}-{secrets.token_hex(2)}"
    return _out(store.upsert_product({"id": pid, **body.model_dump()}))


@router.put("/products/{product_id}")
def update_product(product_id: str, body: ProductIn) -> dict:
    cur = store.get_product(product_id)
    if not cur:
        raise HTTPException(404, "unknown_product")
    return _out(store.upsert_product({"id": product_id, "image": cur.get("image"), **body.model_dump()}))


@router.post("/products/{product_id}/image")
async def upload_image(product_id: str, file: UploadFile = File(...)) -> dict:
    if not store.get_product(product_id):
        raise HTTPException(404, "unknown_product")
    data = await file.read(MAX_IMAGE + 1)
    if len(data) > MAX_IMAGE:
        raise HTTPException(413, "image_too_large")
    kind = next((v for magic, v in IMAGE_TYPES.items() if data.startswith(magic)), None)
    if not kind or (kind[0] == "webp" and data[8:12] != b"WEBP"):
        raise HTTPException(415, "unsupported_image")  # podle obsahu souboru, ne podle přípony
    name = f"{re.sub(r'[^a-z0-9-]', '', product_id)}.{kind[0]}"
    for old in _images_dir().glob(f"{name.rsplit('.', 1)[0]}.*"):
        old.unlink(missing_ok=True)
    (_images_dir() / name).write_bytes(data)
    store.set_product_image(product_id, name)
    return _out(store.get_product(product_id))  # type: ignore[arg-type]


@router.get("/products/{product_id}/image")
def get_image(product_id: str) -> FileResponse:
    p = store.get_product(product_id)
    if not p or not p.get("image"):
        raise HTTPException(404, "no_image")
    path = _images_dir() / p["image"]
    if not path.exists():
        raise HTTPException(404, "no_image")
    media = next(t for ext, t in (v for v in IMAGE_TYPES.values()) if p["image"].endswith(ext))
    return FileResponse(path, media_type=media, headers={"cache-control": "private, max-age=86400"})


class Item(BaseModel):
    product_id: str
    size: str | None = Field(default=None, max_length=10)
    qty: int = Field(default=1, ge=1, le=12)


class PrescriptionIn(BaseModel):
    items: list[Item] = Field(min_length=1, max_length=10)
    note: str | None = Field(default=None, max_length=300)
    request_id: int | None = None  # žádost pacienta z mobilní aplikace, kterou předpis vyřizuje
    acknowledged: list[str] = Field(default_factory=list)  # výstrahy kontroly potvrzené „Beru na vědomí“ (docs/25)
    signed_by: str = Field(default="personál", max_length=80)


def _entitlements(pid: str) -> dict:
    data = datastore.snapshot()
    if pid not in data:
        raise HTTPException(404, "patient_not_found")
    return PatientView(data[pid], datastore.demo_today(data)).detail().get("entitlements") or {}


@router.get("/patients/{pid}/prescriptions")
def patient_prescriptions(pid: str) -> dict:
    ent = _entitlements(pid)
    return {"entitlements": ent, "prescriptions": store.list_prescriptions(pid)}


@router.post("/patients/{pid}/prescriptions")
def prescribe(pid: str, body: PrescriptionIn) -> dict:
    ent = _entitlements(pid)
    items = []
    for it in body.items:
        p = store.get_product(it.product_id)
        if not p or not p["active"]:
            raise HTTPException(422, f"unknown_product: {it.product_id}")
        if p["sizes"] and it.size not in p["sizes"]:
            raise HTTPException(422, f"size_required: {p['name']}")
        items.append({"product_id": p["id"], "name": p["name"], "category": p["category"], "size": it.size,
                      "qty": it.qty, "entitled": bool(ent.get(p["category"], {}).get("entitled_now")),
                      "entitled_from": ent.get(p["category"], {}).get("due")})
    # stejná kontrola a odeslání ePoukazu jako objednávka (docs/25): bez potvrzení výstrah 409 se seznamem výstrah
    from app.routers.orders import _view, send_order
    lines = [{"code": i["category"], "qty": i["qty"], "size": i["size"], "label": i["name"]}
             for i in items if i["category"] in rules.ITEMS]
    order = (send_order(_view(pid), lines, body.acknowledged, body.note, body.signed_by, body.request_id)
             if lines else None)
    rid = store.add_prescription(pid, items, (body.note or "").strip() or None, body.request_id)
    if body.request_id:
        store.set_component_request_status(body.request_id, "ready")
        mail.notify(pid, "aids")
    out = next(x for x in store.list_prescriptions(pid) if x["id"] == rid)
    return {**out, "epoukaz": order}
