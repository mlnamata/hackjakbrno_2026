"use client";

// ePoukaz Přehled (AMIS*HD, bezkontextová úloha): všechny vystavené poukazy s filtry a tlačítkem „Načíst změny“.
// Sloupec „Změna“ ukazuje poukazy, u kterých výdejna nebo pojišťovna změnila stav a lékař má něco udělat.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { CloudDownload } from "@/components/icons";
import { Button, Card, ErrorBox, Loading, PageHeader, Pill } from "@/components/ui";
import { TYPES, approvalTone, stateTone, type Epk } from "@/components/epoukaz-ui";
import { api, czDate, postJson } from "@/lib/api";
import { PatientName } from "@/lib/patient-names";

const field = "h-11 w-full rounded-md border border-line bg-surface px-3 text-[0.95rem] focus:border-primary focus:bg-white focus:outline-none";

export function EpoukazOverview() {
  const router = useRouter();
  const [rows, setRows] = useState<Epk[] | null>(null);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [types, setTypes] = useState<string[]>([]);
  const [user, setUser] = useState("");
  const [workplace, setWorkplace] = useState("");
  const [onlyChanges, setOnlyChanges] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    const q = new URLSearchParams({ ...(from && { from }), ...(to && { to }), ...(types.length && { types: types.join(",") }),
      ...(user && { user }), ...(workplace && { workplace }), ...(onlyChanges && { only_changes: "true" }) });
    api<Epk[]>(`/epoukaz/prehled?${q}`).then((r) => { setRows(r); setError(null); }).catch((e: Error) => setError(e.message));
  }, [from, to, types, user, workplace, onlyChanges]);
  useEffect(() => { void Promise.resolve().then(load); }, [load]);

  async function loadChanges() {
    setBusy(true); setNotice(null);
    try {
      const r = await postJson<{ events_applied: number; changed: number[] }>("/epoukaz/nacist-zmeny", {});
      setNotice(r.changed.length ? `Načteno ${r.events_applied} změn u ${r.changed.length} poukazů, označeny ve sloupci Změna.` : "Žádné nové změny od výdejen ani pojišťoven.");
      load();
    } catch (e) { setError((e as Error).message); }
    setBusy(false);
  }
  const toggleType = (t: string) => setTypes((a) => (a.includes(t) ? a.filter((x) => x !== t) : [...a, t]));
  const nChanged = rows?.filter((r) => r.changed).length ?? 0;

  return (
    <div className="space-y-5">
      <PageHeader title="ePoukaz přehled" sub="Všechny vystavené poukazy. Načtením změn zjistíte, kde výdejna nebo pojišťovna posunula stav a čeká se na vás."
        actions={<Button onClick={loadChanges} disabled={busy}><CloudDownload className="size-4" aria-hidden="true" />Načíst změny</Button>} />
      <ErrorBox error={error} />
      {notice && <p role="status" className="rounded-md border border-line bg-primary-soft p-3">{notice}</p>}

      <Card title="Filtry">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="text-sm font-semibold">Datum od<input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={`${field} mt-1 font-normal`} /></label>
          <label className="text-sm font-semibold">Datum do<input type="date" value={to} onChange={(e) => setTo(e.target.value)} className={`${field} mt-1 font-normal`} /></label>
          <label className="text-sm font-semibold">Jméno uživatele<input value={user} onChange={(e) => setUser(e.target.value)} className={`${field} mt-1 font-normal`} /></label>
          <label className="text-sm font-semibold">Pracoviště<input value={workplace} onChange={(e) => setWorkplace(e.target.value)} className={`${field} mt-1 font-normal`} /></label>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2" role="group" aria-label="Typ ePoukazu">
          {Object.entries(TYPES).map(([k, l]) => (
            <button key={k} type="button" aria-pressed={types.includes(k)} onClick={() => toggleType(k)}
              className={`min-h-10 rounded-md border px-3 text-sm ${types.includes(k) ? "border-primary bg-primary text-white" : "border-line bg-white"}`}>{l}</button>
          ))}
          <label className="ml-auto flex min-h-11 items-center gap-2 font-semibold"><input type="checkbox" className="size-5" checked={onlyChanges} onChange={(e) => setOnlyChanges(e.target.checked)} />Pouze změny{nChanged > 0 && ` (${nChanged})`}</label>
        </div>
      </Card>

      <Card>
        {rows === null ? <Loading /> : rows.length === 0 ? <p className="text-muted">Žádné poukazy pro zadané filtry.</p> : (
          <div className="overflow-x-auto"><table className="w-full min-w-[820px] text-[0.92rem]" data-testid="epk-overview">
            <thead><tr className="border-b border-line text-left text-muted">
              <th className="py-2 pr-2">ID</th><th className="pr-2">Typ poukazu</th><th className="pr-2">Číslo poukazu</th><th className="pr-2">Změna</th>
              <th className="pr-2">Stav poukazu</th><th className="pr-2">Stav schválení</th><th className="pr-2">Pacient</th><th className="pr-2">Vystaveno</th><th className="pr-2">Pracoviště</th><th>Vystavil</th>
            </tr></thead>
            <tbody>
              {rows.map((r) => (
                // celý řádek otevře detail poukazu (dřív jen číslo ID); odkaz na pacienta zůstává
                <tr key={r.id} data-testid="epk-row" onClick={(e) => { if (!(e.target as HTMLElement).closest("a")) router.push(`/pacienti/${r.patient_id}/epoukaz?id=${r.id}`); }}
                  className="cursor-pointer border-b border-line hover:bg-primary-soft">
                  <td className="py-2 pr-2 tabular-nums"><Link className="font-semibold text-primary underline" href={`/pacienti/${r.patient_id}/epoukaz?id=${r.id}`} aria-label={`Otevřít poukaz ${r.id}`}>{r.id}</Link></td>
                  <td className="pr-2">{r.type_label}<span className="block text-muted">{r.item}</span></td>
                  <td className="pr-2 tabular-nums">{r.number ?? "–"}</td>
                  <td className="pr-2">{r.changed ? <Pill tone="warn">ano</Pill> : "ne"}</td>
                  <td className="pr-2"><Pill tone={stateTone(r.state)}>{r.state_label}</Pill></td>
                  <td className="pr-2">{r.approval_label ? <Pill tone={approvalTone(r.approval)}>{r.approval_label}</Pill> : "–"}</td>
                  <td className="pr-2"><Link href={`/pacienti/${r.patient_id}`} className="block whitespace-nowrap font-semibold hover:text-primary hover:underline"><PatientName id={r.patient_id} display={r.patient_display} /></Link><span className="block whitespace-nowrap text-[0.8rem] text-muted">{r.patient_id}</span></td>
                  <td className="pr-2 tabular-nums">{czDate(r.issued_on)}</td>
                  <td className="pr-2">{r.workplace ?? "–"}</td><td>{r.issuer ?? "–"}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
        )}
      </Card>
    </div>
  );
}
