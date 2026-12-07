"use client";

// Vyhledání pacienta (Alt+P): pop-up po vzoru nemocničního systému. Lokální registr hledá v MPI ClinicFlow podle
// jména, RČ, data narození nebo pseudonymu; kmenový registr načte pacienta z aktivního NIS podle RČ.
// Výsledky ukazují jméno, RČ a datum narození: aplikaci používá jen personál (v demu fiktivní osoby).
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, Search, X } from "@/components/icons";
import { AdherenceBadge, SeverityBadge } from "@/components/ui";
import { ApiError, api, czDate, postJson } from "@/lib/api";
import type { AdherenceCategory, PatientRow, Severity } from "@/lib/types";

type Hit = {
  id: string; display: string; name?: string | null; rc?: string | null; birth_date?: string | null; birth_year: number | null; dg: { code: string; text: string } | null; on_pap: boolean;
  severity?: Severity; device?: string | null; adherence_30d_pct?: number | null; adherence_category?: AdherenceCategory; ess_last?: number | null;
  alerts?: number; alerts_top?: "high" | "medium" | "low" | null; next_visit?: string | null; matched?: string[];
};
type Intake = { status: "existing" | "created"; patient_id: string; display: string; source: string;
  masked: { initials: string; name?: string; rc?: string; birth_date?: string; birth_year: number; sex: string; insurer: string | null }; exchange?: string; conflicts?: string[] };
type Tab = "local" | "nis";
type NisRow = { ref: number; name: string; birth_date: string; birth_year: number; sex: string; insurer: string | null; rc: string; patient_id: string | null };

const EMPTY = { family: "", given: "", rc: "", birth_date: "", pid: "" };
const INTAKE_ERR: Record<string, string> = {
  invalid_rc: "Rodné číslo nemá platný tvar.", not_in_nis: "Pacient není v nemocničním systému nalezen.",
  manual_review_needed: "Údaje se částečně shodují s více záznamy, rozhodne lékař.",
};

/** Lokální registr: hledání v MPI (`/patients/lookup`). Když ho backend ještě nemá (starší nasazení na Pi),
 *  záložně seznam `/patients` filtrovaný podle ID a pseudonymu, ať pop-up pacienty vždy ukáže. */
async function findLocal(c: Partial<Record<keyof typeof EMPTY | "q", string>>): Promise<Hit[]> {
  const params = new URLSearchParams(Object.entries(c).filter((e): e is [string, string] => !!e[1]?.trim()));
  try {
    return await api<Hit[]>(`/patients/lookup?${params}`);
  } catch (e) {
    if (!(e instanceof ApiError) || ![404, 405, 422].includes(e.status)) throw e;
  }
  // záloha: všechna slova dotazu musí sedět na ID, pseudonym nebo diagnózu (bez diakritiky)
  const rows = await api<PatientRow[]>("/patients");
  const fold = (t: string) => t.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const tokens = fold(`${c.q ?? ""} ${c.pid ?? ""}`).split(/\s+/).filter(Boolean);
  const pidNum = (t: string) => (/^s?\d{1,3}$/.test(t) ? Number(t.replace("s", "")) : null);
  return rows.filter((r) => tokens.every((t) => {
    const n = pidNum(t);
    if (n !== null) return Number(r.id.slice(1)) === n;
    return fold(`${r.id} ${r.display} ${r.name ?? ""} ${r.rc ?? ""} ${r.dg?.code ?? ""} ${r.dg?.text ?? ""}`).includes(t);
  })).map((r) => ({ id: r.id, display: r.display, name: r.name, rc: r.rc, birth_date: r.birth_date, birth_year: r.birth_date ? Number(r.birth_date.slice(0, 4)) : null, dg: r.dg, on_pap: r.on_pap,
    severity: r.severity, adherence_30d_pct: r.adherence_30d_pct, adherence_category: r.adherence_category, ess_last: r.ess_last,
    alerts: r.alerts.length, next_visit: r.next_visit }));
}

const field = "h-12 w-full rounded-md border border-line bg-surface px-3 text-[0.95rem] placeholder:text-muted focus:border-primary focus:bg-white focus:outline-none";

export type Picked = { id: string; display: string };
/** Na stránce Dotazník otevře Alt+P výběr pacienta s akcemi pro dotazník (místo obecného vyhledání). */
export const KIOSK_SEARCH_EVENT = "sf-kiosk-search";

/** `actions` = vlastní tlačítka u řádku (např. Dotazník: Předat tablet, Otevřít zde); bez nich klik otevře detail.
 *  `below` = obsah pod výsledky (např. seznam tabletů pro vybraného pacienta). */
export function PatientSearch({ open, onClose, title = "Vyhledání pacienta", actions, below }: {
  open: boolean; onClose: () => void; title?: string; actions?: (p: Picked) => ReactNode; below?: ReactNode;
}) {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("local");
  const [crit, setCrit] = useState(EMPTY);
  const [q, setQ] = useState("");
  const [nisRc, setNisRc] = useState("");
  const [hits, setHits] = useState<Hit[] | null>(null);
  const [nis, setNis] = useState<Intake | null>(null);
  const [dir, setDir] = useState<NisRow[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [per, setPer] = useState(10);
  const [page, setPage] = useState(0);
  const quick = useRef<HTMLInputElement | null>(null);
  const reqId = useRef(0);

  useEffect(() => {
    if (!open) return;
    quick.current?.focus();
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [open, onClose, tab]);

  const loadDir = useCallback(() => {
    api<{ patients: NisRow[] }>("/nis/directory").then((d) => setDir(d.patients)).catch(() => setDir([]));
  }, []);
  useEffect(() => { if (open && tab === "nis" && dir === null) loadDir(); }, [open, tab, dir, loadDir]);

  /** Načtení pacienta z řádku kmenového registru (RČ zná jen server). */
  async function takeRow(r: NisRow) {
    setBusy(true); setErr(null); setNis(null);
    try { setNis(await postJson<Intake>("/patients", { ref: r.ref })); loadDir(); } catch (e) {
      setErr(INTAKE_ERR[e instanceof ApiError ? e.message : ""] ?? "Načtení z kmenového registru se nepodařilo.");
    }
    setBusy(false);
  }

  const search = useCallback(async () => {
    setBusy(true); setErr(null); setPage(0);
    if (tab === "local") {
      const my = ++reqId.current; // při rychlém psaní platí jen poslední dotaz, starší odpovědi se zahodí
      const found = await findLocal({ ...crit, q }).catch(() => null);
      if (my !== reqId.current) return;
      if (found === null) setErr("Pacienty se nepodařilo načíst, zkontrolujte spojení se serverem.");
      setHits(found ?? []);
    } else {
      setNis(null);
      try { setNis(await postJson<Intake>("/patients", { rc: nisRc })); loadDir(); } catch (e) {
        setErr(INTAKE_ERR[e instanceof ApiError ? e.message : ""] ?? "Načtení z kmenového registru se nepodařilo.");
      }
    }
    setBusy(false);
  }, [tab, crit, q, nisRc, loadDir]);

  // lokální registr hledá už při psaní (s krátkou prodlevou), Enter nebo tlačítko hledají hned
  const firstRun = useRef(true);
  useEffect(() => {
    if (!open || tab !== "local") return;
    if (firstRun.current) { firstRun.current = false; return; }
    const t = setTimeout(() => { void search(); }, 300);
    return () => clearTimeout(t);
  }, [open, tab, crit, q]); // eslint-disable-line react-hooks/exhaustive-deps

  function clear() { setCrit(EMPTY); setQ(""); setNisRc(""); setNis(null); if (tab === "nis") loadDir(); setErr(null); quick.current?.focus(); void findLocal({}).then(setHits).catch(() => setHits([])); }

  // po otevření hned ukázat pacienty z databáze; hledání seznam zužuje
  useEffect(() => {
    if (!open) return;
    let alive = true;
    findLocal({}).then((h) => { if (alive) setHits((cur) => cur ?? h); }).catch(() => { if (alive) setHits((cur) => cur ?? []); });
    return () => { alive = false; };
  }, [open]);
  function openPatient(id: string) { onClose(); router.push(`/pacienti/${id}`); }

  if (!open) return null;
  const total = hits?.length ?? 0;
  const pages = Math.max(1, Math.ceil(total / per));
  const shown = (hits ?? []).slice(page * per, page * per + per);
  const set = (k: keyof typeof EMPTY) => (e: React.ChangeEvent<HTMLInputElement>) => setCrit((c) => ({ ...c, [k]: e.target.value }));
  const pageBtn = "inline-flex size-10 items-center justify-center rounded-md text-muted hover:bg-surface disabled:opacity-30";

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto overscroll-contain bg-black/40 p-3 sm:p-8" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div role="dialog" aria-modal="true" aria-labelledby="ps-title" data-testid="patient-search"
        className="w-full max-w-5xl rounded-lg bg-white shadow-2xl">
        <div className="flex items-center justify-between gap-3 px-5 pt-4">
          <h2 id="ps-title" className="flex items-center gap-2 text-[1.05rem] font-semibold">
            {title} <kbd className="rounded border border-line bg-surface px-1.5 text-[0.72rem] font-normal text-muted">Alt + P</kbd>
          </h2>
          <button type="button" onClick={onClose} aria-label="Zavřít" className="inline-flex size-10 items-center justify-center rounded-md hover:bg-surface"><X className="size-5" /></button>
        </div>

        <div role="tablist" aria-label="Registr" className="mt-2 grid grid-cols-2 border-b border-line">
          {([["local", "Lokální registr"], ["nis", "Kmenový registr"]] as const).map(([t, l]) => (
            <button key={t} role="tab" type="button" aria-selected={tab === t} onClick={() => { setTab(t); setErr(null); }}
              className={`min-h-12 border-b-2 text-[0.88rem] font-semibold uppercase tracking-wide ${tab === t ? "border-primary text-primary" : "border-transparent text-muted hover:text-foreground"}`}>{l}</button>
          ))}
        </div>

        <form className="px-5 pb-5 pt-4" onSubmit={(e) => { e.preventDefault(); void search(); }}>
          {tab === "local" ? (
            <>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <input aria-label="Příjmení" placeholder="Příjmení" value={crit.family} onChange={set("family")} className={field} autoComplete="off" />
                <input aria-label="Jméno" placeholder="Jméno" value={crit.given} onChange={set("given")} className={field} autoComplete="off" />
                <input aria-label="Rodné číslo" placeholder="Rodné číslo" value={crit.rc} onChange={set("rc")} inputMode="numeric" className={field} autoComplete="off" />
                <input aria-label="Datum narození" type="date" value={crit.birth_date} onChange={set("birth_date")} className={field} />
                <input aria-label="ID pacienta" placeholder="ID pacienta (např. S001 nebo 1)" value={crit.pid} onChange={set("pid")} className={field} autoComplete="off" />
              </div>
              <div className="mt-4 flex">
                <label className="relative flex-1">
                  <span className="absolute -top-2 left-2 bg-white px-1 text-[0.72rem] font-medium text-primary">Hledat pacienta</span>
                  <input ref={quick} value={q} onChange={(e) => setQ(e.target.value)} data-testid="ps-quick" autoComplete="off"
                    className="h-12 w-full rounded-l-md border-2 border-primary px-3 text-[1rem] focus:outline-none" />
                </label>
                <button type="submit" disabled={busy} className="inline-flex h-12 items-center gap-2 rounded-r-md bg-primary px-6 font-semibold uppercase tracking-wide text-white hover:brightness-110 disabled:opacity-60">
                  <Search className="size-5" aria-hidden="true" />Hledat
                </button>
              </div>
              <p className="mt-1 text-[0.8rem] text-muted">Hledá se už při psaní. Můžete kombinovat více slov: jméno a příjmení („Alena Hrubá“), ID („S001“ i „1“), rodné číslo, datum nebo rok narození („1. 3. 1954“, „1954“), diagnózu („G47.3“), pohlaví („žena“) nebo přístroj („ResMed“).</p>
            </>
          ) : (
            <>
              <div className="flex">
                <label className="relative flex-1">
                  <span className="absolute -top-2 left-2 bg-white px-1 text-[0.72rem] font-medium text-primary">Rodné číslo</span>
                  <input ref={quick} value={nisRc} onChange={(e) => setNisRc(e.target.value)} inputMode="numeric" autoComplete="off" placeholder="např. 751120/1000" data-testid="ps-nis-rc"
                    className="h-12 w-full rounded-l-md border-2 border-primary px-3 text-[1rem] focus:outline-none" />
                </label>
                <button type="submit" disabled={busy || nisRc.replace(/\D/g, "").length < 9} className="inline-flex h-12 items-center gap-2 rounded-r-md bg-primary px-6 font-semibold uppercase tracking-wide text-white hover:brightness-110 disabled:opacity-60">
                  <Search className="size-5" aria-hidden="true" />Hledat
                </button>
              </div>
              <p className="mt-1 text-[0.8rem] text-muted">Seznam pacientů aktivního nemocničního systému. Vyberte řádek, nebo zadejte rodné číslo. Existujícího najde, nového založí.</p>
            </>
          )}

          <div className="mt-3 flex justify-end">
            <button type="button" onClick={clear} className="min-h-10 rounded-md px-3 text-[0.85rem] font-semibold uppercase tracking-wide text-bad hover:bg-bad-soft">Vymazat kritéria</button>
          </div>
          {err && <p role="alert" className="mt-2 text-[0.92rem] font-medium text-bad">{err}</p>}

          <div className="mt-2 overflow-x-auto">
            <table className="w-full min-w-[860px] text-left text-[0.92rem]">
              <thead>
                <tr className="border-b border-line text-[0.75rem] uppercase tracking-wide text-muted">
                  <th className="py-2 pr-3 font-medium">Pacient</th><th className="py-2 pr-3 font-medium">Datum narození</th>
                  <th className="py-2 pr-3 font-medium">Rodné číslo</th><th className="py-2 pr-3 font-medium">Diagnóza · tíže</th>
                  <th className="py-2 pr-3 font-medium">PAP · adherence</th><th className="py-2 pr-3 font-medium">Kontrola</th><th className="py-2 text-right font-medium">Akce</th>
                </tr>
              </thead>
              <tbody data-testid="ps-results">
                {tab === "local" && shown.map((h) => (
                  <tr key={h.id} className={`border-b border-line ${actions ? "" : "cursor-pointer hover:bg-primary-soft"}`} onClick={actions ? undefined : () => openPatient(h.id)}>
                    <td className="py-2.5 pr-3">
                      <span className="block font-semibold">{h.name ?? h.display}</span>
                      {h.name && <span className="block text-[0.82rem] text-muted">{h.display}</span>}
                      {(h.alerts ?? 0) > 0 && <span className={`text-[0.8rem] font-semibold ${h.alerts_top === "high" ? "text-bad" : "text-warn"}`}>{h.alerts} upozornění</span>}
                      {!!h.matched?.length && <span className="block text-[0.78rem] text-muted">nalezeno: {h.matched.join(", ")}</span>}
                    </td>
                    <td className="py-2.5 pr-3 tabular-nums">{h.birth_date ? czDate(h.birth_date) : h.birth_year ?? "–"}</td>
                    <td className="py-2.5 pr-3 font-mono tabular-nums">{h.rc ?? "–"}</td>
                    <td className="py-2.5 pr-3">
                      <span className="block">{h.dg ? h.dg.code : "–"}{h.ess_last != null && <span className="text-muted"> · ESS {h.ess_last}</span>}</span>
                      {h.severity !== undefined && <SeverityBadge s={h.severity} compact />}
                    </td>
                    <td className="py-2.5 pr-3">
                      {h.on_pap ? <>
                        <span className="block text-[0.85rem]">{h.device ?? "PAP"}</span>
                        {h.adherence_category !== undefined && <AdherenceBadge c={h.adherence_category} pct={h.adherence_30d_pct} />}
                      </> : <span className="text-muted">bez přístroje</span>}
                    </td>
                    <td className="py-2.5 pr-3 tabular-nums">{h.next_visit ? czDate(h.next_visit) : "–"}</td>
                    <td className="py-2.5 text-right">{actions ? <span className="inline-flex flex-wrap justify-end gap-2">{actions({ id: h.id, display: h.display })}</span>
                      : <button type="button" onClick={(e) => { e.stopPropagation(); openPatient(h.id); }} className="min-h-9 rounded-md px-3 font-semibold text-primary hover:bg-primary-soft">Otevřít</button>}</td>
                  </tr>
                ))}
                {tab === "nis" && nis && (
                  <tr className={`border-b border-line ${actions ? "" : "cursor-pointer hover:bg-primary-soft"}`} onClick={actions ? undefined : () => openPatient(nis.patient_id)}>
                    <td className="py-2.5 pr-3"><span className="block font-semibold">{nis.masked.name ?? nis.display}</span>
                      <span className="text-[0.82rem] text-muted">{nis.display} ({nis.status === "created" ? "nově založen" : "už evidován"}, {nis.source === "nis-a" ? "NIS-A" : "NIS-B"})</span></td>
                    <td className="py-2.5 pr-3 tabular-nums">{nis.masked.birth_date ? czDate(nis.masked.birth_date) : nis.masked.birth_year}</td>
                    <td className="py-2.5 pr-3 font-mono tabular-nums">{nis.masked.rc ?? "–"}</td><td className="py-2.5 pr-3">{nis.masked.insurer ? `pojišťovna ${nis.masked.insurer}` : "–"}</td>
                    <td className="py-2.5 pr-3 text-muted">–</td><td className="py-2.5 pr-3 text-muted">–</td>
                    <td className="py-2.5 text-right">{actions ? <span className="inline-flex flex-wrap justify-end gap-2">{actions({ id: nis.patient_id, display: nis.display })}</span>
                      : <button type="button" onClick={(e) => { e.stopPropagation(); openPatient(nis.patient_id); }} className="min-h-9 rounded-md px-3 font-semibold text-primary hover:bg-primary-soft">Otevřít</button>}</td>
                  </tr>
                )}
                {tab === "nis" && !nis && (dir ?? []).map((r) => (
                  <tr key={r.ref} data-testid={`nis-row-${r.ref}`} className="border-b border-line">
                    <td className="py-2.5 pr-3"><span className="block font-semibold">{r.name}</span>
                      <span className="text-[0.82rem] text-muted">{r.patient_id ?? "není v ClinicFlow"}</span></td>
                    <td className="py-2.5 pr-3 tabular-nums">{czDate(r.birth_date)}</td>
                    <td className="py-2.5 pr-3 font-mono tabular-nums">{r.rc}</td>
                    <td className="py-2.5 pr-3">{r.sex === "female" ? "žena" : "muž"}{r.insurer ? `, pojišťovna ${r.insurer}` : ""}</td>
                    <td className="py-2.5 pr-3 text-muted">–</td><td className="py-2.5 pr-3 text-muted">–</td>
                    <td className="py-2.5 text-right">
                      {r.patient_id && !actions
                        ? <button type="button" onClick={() => openPatient(r.patient_id!)} className="min-h-9 rounded-md px-3 font-semibold text-primary hover:bg-primary-soft">Otevřít</button>
                        : <button type="button" disabled={busy} onClick={() => void takeRow(r)} className="min-h-9 rounded-md px-3 font-semibold text-primary hover:bg-primary-soft disabled:opacity-50">{r.patient_id ? "Vybrat" : "Načíst do ClinicFlow"}</button>}
                    </td>
                  </tr>
                ))}
                {((tab === "local" && total === 0) || (tab === "nis" && !nis && !dir?.length)) && (
                  <tr><td colSpan={7} className="py-6 text-center text-muted">{busy || (tab === "nis" && dir === null) ? "Načítám…" : "Nejsou dostupná žádná data"}</td></tr>
                )}
              </tbody>
            </table>
          </div>

          {tab === "nis" && nis && (
            <div role="status" className="mt-3 text-[0.9rem]">
              <p className="font-medium">{nis.status === "created" ? "Nový pacient založen: " : "Pacient už je evidován: "}{nis.display}</p>
              {!!nis.conflicts?.length && <p className="mt-1 text-warn">Rozdíl proti záznamu: {nis.conflicts.join("; ")}</p>}
              {nis.exchange && (
                <details className="mt-1">
                  <summary className="cursor-pointer text-muted">Ukázat výměnu s NIS</summary>
                  <pre tabIndex={0} aria-label="Výměna s NIS" className="mt-2 max-h-56 overflow-auto whitespace-pre-wrap break-words rounded-md bg-surface p-2 font-mono text-xs">{nis.exchange}</pre>
                </details>
              )}
            </div>
          )}

          {tab === "local" && (
            <div className="mt-3 flex flex-wrap items-center justify-end gap-x-5 gap-y-2 text-[0.88rem] text-muted">
              <label className="flex items-center gap-2">Položek na stránku
                <select value={per} onChange={(e) => { setPer(Number(e.target.value)); setPage(0); }} className="h-10 rounded-md border border-line bg-white px-2 text-foreground">
                  {[10, 25, 50].map((n) => <option key={n} value={n}>{n}</option>)}
                </select>
              </label>
              <span className="tabular-nums">{total ? `${page * per + 1}–${Math.min(total, page * per + per)} z ${total}` : "0–0 z 0"}</span>
              <span className="flex">
                <button type="button" aria-label="První stránka" className={pageBtn} disabled={page === 0} onClick={() => setPage(0)}><ChevronsLeft className="size-4" /></button>
                <button type="button" aria-label="Předchozí stránka" className={pageBtn} disabled={page === 0} onClick={() => setPage((p) => p - 1)}><ChevronLeft className="size-4" /></button>
                <span className="inline-flex size-10 items-center justify-center tabular-nums text-foreground">{page + 1}</span>
                <button type="button" aria-label="Další stránka" className={pageBtn} disabled={page >= pages - 1} onClick={() => setPage((p) => p + 1)}><ChevronRight className="size-4" /></button>
                <button type="button" aria-label="Poslední stránka" className={pageBtn} disabled={page >= pages - 1} onClick={() => setPage(pages - 1)}><ChevronsRight className="size-4" /></button>
              </span>
            </div>
          )}
        </form>
        {below && <div className="border-t border-line px-5 pb-5 pt-4">{below}</div>}
      </div>
    </div>
  );
}
