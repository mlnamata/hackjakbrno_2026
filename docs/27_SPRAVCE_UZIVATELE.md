# 27 Správce a uživatelé

> Kód: `web/src/lib/auth.ts` (role, oprávnění, cookie), `web/src/app/(staff)/uzivatele/page.tsx`,
> `web/src/app/api/auth/login/route.ts`, `pi/backend/app/routers/accounts.py`. Testy: `pi/backend/tests/test_accounts.py`,
> E2E `02-role`, `23-spravce-uzivatele`.

## Role

| Role | Smí |
|---|---|
| **Správce** (`admin`) | vše, co lékař, a navíc **Uživatelé** (zakládá, upravuje profily, mění role a hesla, blokuje, maže) a konfiguraci systému (Nastavení → Přístupy, `/api/admin/*`) |
| Lékař (`doctor`) | klinická práce: zprávy a jejich finalizace, NIS, varování, objednávky, Nastavení (tablet, upozornění) |
| Sestra (`nurse`) | dotazníky, tablet, import, objednávky pomůcek; bez finalizace zpráv, NIS a správy |
| Porota (`demo`) | jako lékař na syntetických datech, bez správy, SMS a osobních údajů |

## Účty a přihlášení

Přihlášení je jméno + heslo, role se určí podle účtu. Jméno nezávisí na diakritice a velikosti písmen („Lékař“ = `lekar`).

1. **Účty z prostředí** (Vercel env, fungují i bez spojení s Pi): `admin` s `ADMIN_PASSWORD`, `lekar` s `DOCTOR_PASSWORD`, `sestra` s `NURSE_PASSWORD`, další v `STAFF_USERS` (`jmeno:heslo:role:Popisek;…`). V aplikaci jsou jen ke čtení.
2. **Účty založené správcem** v aplikaci (Uživatelé): uložené v databázi stavu na Pi, heslo jen jako hash (scrypt se solí). Přihlašovací route webu je ověří na backendu (`POST /accounts/verify`, s tokenem).

Cookie relace je podepsaná (HMAC) a nese roli, platnost a přihlašovací jméno.

## Vynucená změna hesla (#71)

Heslo, které nastaví správce (nový účet i reset hesla), je **dočasné**: po přihlášení proxy uživatele pošle na
`/zmena-hesla` a jinam ho nepustí (API vrací 403 `password_change_required`), dokud si heslo nezmění. Nové heslo
musí mít aspoň 8 znaků a být jiné než současné. Změnit heslo jde i dobrovolně z menu profilu (Změnit heslo).
Backend: sloupec `must_change` v `staff_accounts`, `POST /accounts/{username}/password` (ověří současné heslo).
Web: `web/src/app/zmena-hesla/page.tsx`, `web/src/app/api/auth/password/route.ts`, `mustChangePassword` v
`lib/auth.ts`. Účtů z prostředí Vercelu se to netýká (heslo je v proměnných prostředí).

## Omezení (vědomě)

- Zablokování nebo změna role platí od příštího přihlášení; běžící relace vyprší nejpozději za 12 h (se „Zapamatovat“ 30 dní). Okamžité odhlášení všech: změnit `SESSION_SECRET` na Vercelu.
- Bez spojení s Pi se přihlásí jen účty z prostředí (proto `admin` z `ADMIN_PASSWORD` existuje vždy a správa se nemůže zamknout).
