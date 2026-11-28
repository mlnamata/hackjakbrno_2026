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

## Rychlý vstup bez hesla (rozhodnutí majitele 28. 11.)
Pro předvádění má `/prihlaseni` nahoře tlačítka **Lékař**, **Sestra** a **Pacient**. Heslo se nezadává.
- Lékař a Sestra dostanou plnohodnotnou relaci své role s účtem `lekar` / `sestra` (`POST /api/auth/quick`),
  i když v prostředí heslo sestry není. Pacient otevře aplikaci pacienta s ukázkovým pacientem (`/pacient/demo-S001`).
- Pod tlačítky zůstává přihlášení jménem a heslem (správce, účty založené správcem).
- Rychlý vstup řídí `DEMO_MODE` (výchozí zapnuto). V ostrém provozu s reálnými daty `DEMO_MODE=0`, pak jen jméno a heslo.
- Role „Porota (demo)“ zůstává dostupná přes `/demo` (`POST /api/auth/demo`), na přihlašovací stránce už není.
- **Tablet** se nepřihlašuje: „Toto zařízení je tablet“ je v menu profilu v sidebaru (název tabletu → `/tablet`),
  stejně jako v Nastavení → Tento tablet.

## Kdo je přihlášený i v backendu
Proxy `web/src/app/api/[...path]/route.ts` posílá na backend hlavičky `x-staff-user`, `x-staff-role`
a `x-staff-label` (popisek URL-kódovaný) podle podepsané cookie. Stejné hlavičky od prohlížeče zahodí, takže je nejde
podvrhnout. Backend z nich bere autora (`staff_label()` v `routers/calendar.py`, u účtu od správce popisek z profilu).
Zatím je používají úkoly v kalendáři (`created_by`, `done_by`). Další místa (audit zpráv, poznámky) můžou totéž.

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
