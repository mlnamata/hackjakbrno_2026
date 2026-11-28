"use client";

// Správa uživatelů a profilů (jen správce, docs/27). Účty z prostředí (admin, lekar, sestra, STAFF_USERS) jsou jen
// ke čtení; účty založené tady žijí v databázi na Pi, hesla jen jako hash. Role určuje, co uživatel smí (lib/auth.ts).
import { useCallback, useEffect, useState } from "react";
import { Button, Card, Empty, ErrorBox, PageHeader, Pill, StatusDot } from "@/components/ui";
import { ApiError, api, czDate, postJson } from "@/lib/api";

type Role = "admin" | "doctor" | "nurse";
type Account = { username: string; label: string; role: Role; active: boolean; created_at: string; updated_at: string };
const ROLE: Record<Role, string> = { admin: "Správce", doctor: "Lékař", nurse: "Sestra" };
const RIGHTS: Record<Role, string> = {
  admin: "vidí a smí vše, spravuje uživatele a nastavení systému",
  doctor: "klinická práce: zprávy, finalizace, NIS, varování, objednávky",
  nurse: "dotazníky, tablet, import, objednávky pomůcek; bez finalizace zpráv a NIS",
};
const field = "min-h-11 rounded-md border border-line bg-white px-3 text-base";

function NewAccount({ onDone }: { onDone: () => void }) {
  const [f, setF] = useState({ username: "", label: "", role: "nurse" as Role, password: "" });
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function create(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr(null);
    try {
      await postJson("/accounts", { ...f, username: f.username.trim().toLowerCase(), label: f.label.trim() });
      setF({ username: "", label: "", role: "nurse", password: "" }); onDone();
    } catch (e) {
      setErr(e instanceof ApiError && e.status === 409 ? "Toto přihlašovací jméno už existuje." : e instanceof ApiError && e.status === 422
        ? "Zkontrolujte údaje: jméno jen malá písmena, číslice, - a _ (2–32 znaků), heslo aspoň 8 znaků." : (e as Error).message);
    }
    setBusy(false);
  }
  return (
    <Card title="Nový uživatel" description="Přihlašovací jméno a heslo předejte uživateli osobně. Heslo se uloží jen jako hash.">
      <form onSubmit={create} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_1.4fr_auto_1fr_auto] lg:items-end">
        <label className="flex flex-col gap-1 text-sm font-medium">Přihlašovací jméno
          <input className={field} value={f.username} onChange={(e) => setF({ ...f, username: e.target.value })} placeholder="novakova" autoCapitalize="none" required data-testid="acc-username" />
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium">Jméno a titul (zobrazí se v aplikaci)
          <input className={field} value={f.label} onChange={(e) => setF({ ...f, label: e.target.value })} placeholder="Sestra Nováková" required data-testid="acc-label" />
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium">Role
          <select className={field} value={f.role} onChange={(e) => setF({ ...f, role: e.target.value as Role })} data-testid="acc-role">
            {(Object.keys(ROLE) as Role[]).map((r) => <option key={r} value={r}>{ROLE[r]}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium">Počáteční heslo
          <input className={field} type="password" autoComplete="new-password" minLength={8} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} required data-testid="acc-password" />
        </label>
        <Button type="submit" disabled={busy}>Založit</Button>
      </form>
      <p className="mt-2 text-[0.88rem] text-muted">{ROLE[f.role]}: {RIGHTS[f.role]}.</p>
      <ErrorBox error={err} />
    </Card>
  );
}

function Row({ a, onChange }: { a: Account; onChange: () => void }) {
  const [edit, setEdit] = useState(false);
  const [f, setF] = useState({ label: a.label, role: a.role, password: "" });
  const [err, setErr] = useState<string | null>(null);
  async function put(body: object) {
    setErr(null);
    try { await postJson(`/accounts/${a.username}`, body, "PUT"); setEdit(false); onChange(); }
    catch (e) { setErr(e instanceof ApiError && e.status === 422 ? "Heslo musí mít aspoň 8 znaků." : (e as Error).message); }
  }
  async function remove() {
    if (!confirm(`Smazat uživatele ${a.username}? Přihlásit se už nepůjde.`)) return;
    try { await api(`/accounts/${a.username}`, { method: "DELETE" }); onChange(); } catch (e) { setErr((e as Error).message); }
  }
  return (
    <li className="py-3" data-testid={`acc-${a.username}`}>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="min-w-48 flex-1">
          <p className="font-semibold">{a.label} <span className="font-normal text-muted">({a.username})</span></p>
          <p className="text-[0.88rem] text-muted">změněno {czDate(a.updated_at)}</p>
        </div>
        <Pill tone={a.role === "admin" ? "info" : "neutral"}>{ROLE[a.role]}</Pill>
        <StatusDot tone={a.active ? "ok" : "neutral"}>{a.active ? "aktivní" : "zablokovaný"}</StatusDot>
        <div className="flex flex-wrap gap-1">
          <Button variant="secondary" size="sm" onClick={() => setEdit((x) => !x)}>{edit ? "Zavřít" : "Upravit profil"}</Button>
          <Button variant="ghost" size="sm" onClick={() => put({ active: !a.active })}>{a.active ? "Zablokovat" : "Odblokovat"}</Button>
          <Button variant="danger" size="sm" onClick={remove}>Smazat</Button>
        </div>
      </div>
      {edit && (
        <form onSubmit={(e) => { e.preventDefault(); void put({ label: f.label.trim(), role: f.role, ...(f.password ? { password: f.password } : {}) }); }}
          className="mt-3 grid gap-3 rounded-md bg-surface p-3 sm:grid-cols-[1.4fr_auto_1fr_auto] sm:items-end">
          <label className="flex flex-col gap-1 text-sm font-medium">Jméno a titul
            <input className={field} value={f.label} onChange={(e) => setF({ ...f, label: e.target.value })} required />
          </label>
          <label className="flex flex-col gap-1 text-sm font-medium">Role
            <select className={field} value={f.role} onChange={(e) => setF({ ...f, role: e.target.value as Role })}>
              {(Object.keys(ROLE) as Role[]).map((r) => <option key={r} value={r}>{ROLE[r]}</option>)}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm font-medium">Nové heslo (nevyplněno = beze změny)
            <input className={field} type="password" autoComplete="new-password" minLength={8} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} />
          </label>
          <Button type="submit">Uložit</Button>
        </form>
      )}
      <ErrorBox error={err} />
    </li>
  );
}

export default function UsersPage() {
  const [rows, setRows] = useState<Account[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => {
    api<Account[]>("/accounts").then((r) => { setRows(r); setError(null); })
      .catch((e: Error) => { setRows([]); setError(`Účty se nepodařilo načíst (${e.message}). Bez spojení s Pi jde přihlásit jen účty z prostředí.`); });
  }, []);
  useEffect(() => { load(); }, [load]);

  return (
    <div className="space-y-6">
      <PageHeader title="Uživatelé a profily" sub="Jen pro správce. Role určuje, co uživatel v aplikaci vidí a smí." />
      <ErrorBox error={error} />
      <NewAccount onDone={load} />
      <Card title={`Uživatelé${rows ? ` (${rows.length})` : ""}`} description="Zablokovaný uživatel se už nepřihlásí; přihlášení, které už běží, vyprší nejpozději za 12 h (se zapamatováním 30 dní).">
        {rows === null ? <p className="text-muted">Načítám…</p> : rows.length === 0 ? <Empty>Zatím žádní uživatelé v databázi. Založte je výše.</Empty> : (
          <ul className="divide-y divide-line">{rows.map((a) => <Row key={a.username} a={a} onChange={load} />)}</ul>
        )}
      </Card>
      <Card title="Účty z prostředí (nastavení serveru)" description="Nouzové a výchozí účty z proměnných prostředí na Vercelu. Mění se v nastavení projektu, ne tady.">
        <ul className="list-disc space-y-1 pl-5 text-[0.95rem]">
          <li><strong>admin</strong>: správce, heslo <code>ADMIN_PASSWORD</code> (vždy funguje, i bez spojení s Pi)</li>
          <li><strong>lekar</strong>: lékař, heslo <code>DOCTOR_PASSWORD</code></li>
          <li><strong>sestra</strong>: sestra, heslo <code>NURSE_PASSWORD</code></li>
          <li>další v <code>STAFF_USERS</code> (jmeno:heslo:role:Popisek)</li>
        </ul>
      </Card>
    </div>
  );
}
