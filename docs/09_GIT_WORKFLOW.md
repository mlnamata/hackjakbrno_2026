# 09 · Git workflow: všechno na `main`, zálohy do `backup/*`

> Rozhodnutí týmu: kvůli času se pracuje **přímo na `main`**, žádné PR. Bezpečnost zajišťují oblasti agentů, malé commity, CI a automatické zálohy.

## Každodenní cyklus

```bash
git pull --rebase origin main
```

```bash
git add <jen soubory ze své oblasti>
git commit -m "[C2] import Nox → FHIR DiagnosticReport (#12)"
git pull --rebase origin main
git push origin main
```

- Commit každých **15–30 min** nebo po každé funkční věci. Malé commity = snadný rebase a revert.
- `git add -A` jen když víš, že v pracovním stromu nemáš nic cizího (`git status` první).
- **Zpráva commitu:** `[C1]`…`[C4]`, `[Pi]` nebo `[H]` (člověk) + co se změnilo + `(#issue)`.

## Konflikty

1. `git pull --rebase` hlásí konflikt → podívej se, čí je soubor.
2. **Vlastní oblast:** vyřeš, `git add`, `git rebase --continue`.
3. **Cizí oblast:** `git rebase --abort`, napiš vlastníkovi přes R.U.Ch, svoje změny v jeho souboru zahoď (`git checkout --theirs` nebo request).
4. Sdílené soubory (`README.md`, `docs/04`, `docs/05`) mění jen Claude-1. Ostatní posílají request.

## Zakázáno

- `git push --force` / `--force-with-lease` na `main`
- `git reset --hard` nad commity, které už jsou na `origin`
- commit `.env`, tokenů, `.ruch/`, surových dat VoZP, čehokoli s RČ nebo jménem pacienta
- rozbitý build na `main` déle než 10 minut (oprav, nebo `git revert <sha>`)

## Zálohy

- **Automaticky:** GitHub Action `.github/workflows/backup.yml` každé 2 hodiny vytvoří větev `backup/YYYYMMDD-HHMM` z `main` (a smaže zálohy starší než 2 dny).
- **Ručně** (před riskantní změnou, před pitchem): `bash scripts/backup.sh` → větev `backup/manual-YYYYMMDD-HHMM`.
- **Obnova:** `git checkout -b oprava origin/backup/<čas>`, porovnej, `git revert` problémového commitu na `main`. Nikdy nepřepisuj historii `main`.

## Nasazení z `main`

| Cíl | Jak | Kdy |
|---|---|---|
| Vercel (web) | Git integrace Vercelu, Root Directory `web` | každý push, který mění `web/` (Ignored Build Step) |
| Raspberry Pi (backend) | `pi/deploy/autodeploy.sh` (systemd timer, 60 s) | push, který mění `pi/backend/` |
| Infrastruktura Pi | ručně Claude-Pi | změna `pi/deploy/docker-compose.yml` nebo `pi/deploy/iris/` |

**Vercel Ignored Build Step** (Project Settings → Git → Ignored Build Step → Custom): `[ "$VERCEL_GIT_COMMIT_REF" != "main" ] || git diff --quiet "${VERCEL_GIT_PREVIOUS_SHA:-HEAD^}" HEAD -- . ../shared 2>/dev/null` (exit 0 = build přeskočit: pracovní větve `claude/*` se nestaví vůbec, `main` jen když se změnil `web/` nebo `shared/`; denní limit bezplatného tarifu je 100 nasazení, #57) (Root Directory je `web`; `VERCEL_GIT_PREVIOUS_SHA` zachytí i push více commitů najednou). Šetří build minuty a frontu deployů.

**Od 28. 11. je to v kódu: `web/vercel.json`** (přebíjí nastavení v dashboardu): stejný `ignoreCommand` a navíc `git.deploymentEnabled` vypnuté pro `claude/**` a `backup/**`. Pozor: podle dokumentace Vercelu se **zrušený build (ignoreCommand) stále počítá do limitu nasazení**; limit šetří až `deploymentEnabled: false`, kdy nasazení vůbec nevznikne. Zálohy `backup/*` (každé 2 h) a pracovní větve agentů proto nasazení nespouští. Ověřit po prvním pushi v Deployments (#57).

## Tagy milníků

```bash
git tag -a m1-pruchod -m "M1 první průchod" && git push origin m1-pruchod
```

Před pitchem: `git tag -a pitch -m "verze na pitch"`. Na tuhle verzi se dá kdykoli vrátit.
