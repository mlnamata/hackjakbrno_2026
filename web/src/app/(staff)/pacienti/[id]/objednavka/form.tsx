"use client";

// Objednávka pomůcek přes eRecept / ePoukaz (docs/25). Vše je předvyplněné z dat pacienta (položky podle nároku,
// odůvodnění z diagnózy, přístroje a adherence). Kontrola smysluplnosti běží průběžně; každou výstrahu musí sestra
// potvrdit „Beru na vědomí“, jinak tlačítko Odeslat zůstane zamčené (a server odeslání odmítne).
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, TriangleAlert } from "@/components/icons";
import { Button, Card, ErrorBox, Loading, PageHeader, StatusDot } from "@/components/ui";
import { ApiError, api, czDate, postJson } from "@/lib/api";
import { noteOwnAidChange } from "@/lib/aid-own-changes";
import { SimDot } from "@/components/sim-dot";
import { PatientName } from "@/lib/patient-names";

type Last = { date: string; qty: number; size: string | null; number: string | null; epoukaz_id: number | null; state: string };
type DraftItem = { code: string; label: string; max_qty: number; component: boolean; entitled_now: boolean | null; due: string | null; suggested: boolean;
  last: Last | null; last_size: string | null };
type Order = { id: string; created_at: string; items: { code: string; label: string; qty: number; size?: string | null }[];
  external_id: string; provider: string; warnings: Warning[]; created_by: string; stored: string;
  poukazy?: { id: number; number: string; code: string; label: string; state: string; approval: string | null }[] };
type Draft = { patient_id: string; patient_display: string; items: DraftItem[]; mask_sizes: string[]; justification: string;
  provider: string; orders: Order[]; history: (Last & { code: string; approval: string | null })[] };
type Warning = { key: string; code: string; severity: "high" | "medium" | "low"; item: string | null; text: string };
type Line = { selected: boolean; qty: number; size: string };

const SEV: Record<Warning["severity"], { label: string; cls: string }> = {
  high: { label: "Vysoká", cls: "border-l-bad bg-bad-soft" },
  medium: { label: "Střední", cls: "border-l-warn bg-warn-soft" },
  low: { label: "Nízká", cls: "border-l-info bg-info-soft" },
};

export function OrderForm({ patientId }: { patientId: string }) {
  const params = useSearchParams();
  const preset = useMemo(() => (params.get("komponenty") ?? "").split(",").filter(Boolean), [params]);
  const requestId = Number(params.get("zadost")) || null;
  const [draft, setDraft] = useState<Draft | null>(null);
  const [lines, setLines] = useState<Record<string, Line>>({});
  const [justification, setJustification] = useState("");
  const [warnings, setWarnings] = useState<Warning[] | null>(null);
  const [checkedFor, setCheckedFor] = useState(""); // pro jaké položky platí zobrazené výstrahy
  const [acked, setAcked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<Order | null>(null);
  const [role, setRole] = useState("personál");
  const seq = useRef(0);

  useEffect(() => {
    api<Draft>(`/patients/${patientId}/order-draft`).then((d) => {
      setDraft(d);
      setJustification(d.justification);
      setLines(Object.fromEntries(d.items.map((i) => [i.code, { selected: preset.length ? preset.includes(i.code) : i.suggested, qty: 1, size: i.code === "maska" ? (i.last_size ?? "") : "" }])));
    }).catch((e: Error) => setError(e.message));
    fetch("/api/auth/me", { cache: "no-store" }).then((r) => r.json()).then((m) => m.label && setRole(m.label)).catch(() => {});
  }, [patientId, preset]);

  const items = useMemo(() => Object.entries(lines).filter(([, l]) => l.selected)
    .map(([code, l]) => ({ code, qty: l.qty, ...(code === "maska" && l.size ? { size: l.size } : {}) })), [lines]);

  // průběžná kontrola: každá změna položek = nové výstrahy; potvrzení zůstávají jen u výstrah, které platí dál
  const check = useCallback(async () => {
    const my = ++seq.current;
    try {
      const r = await postJson<{ warnings: Warning[] }>("/orders/check", { patient_id: patientId, items });
      if (my !== seq.current) return;
      setWarnings(r.warnings.filter((w) => w.code !== "empty")); // „nic nevybráno“ už říká text u tlačítka
      setCheckedFor(JSON.stringify(items));
      setAcked((a) => new Set([...a].filter((k) => r.warnings.some((w) => w.key === k))));
    } catch (e) { if (my === seq.current) setError(e instanceof Error ? e.message : String(e)); }
  }, [patientId, items]);
  useEffect(() => {
    if (!draft) return;
    const t = setTimeout(check, 250);
    return () => clearTimeout(t);
  }, [draft, check]);

  const pending = (warnings ?? []).filter((w) => !acked.has(w.key));
  // odeslat jde jen s výstrahami ke stejným položkám, jaké jsou vybrané (žádné odeslání, dokud kontrola běží)
  const upToDate = checkedFor === JSON.stringify(items);
  const canSend = !!draft && items.length > 0 && warnings !== null && upToDate && pending.length === 0 && !busy;

  async function send() {
    setBusy(true); setError(null);
    noteOwnAidChange(requestId, "ready"); // objednávka k žádosti ji označí „připraveno“, toast to tu nehlásí
    try {
      const o = await postJson<Order>("/orders", { patient_id: patientId, items, acknowledged: [...acked], justification, signed_by: role, request_id: requestId });
      setSent(o);
    } catch (e) {
      setError(e instanceof ApiError && e.status === 409 ? "Nejdřív potvrďte všechny výstrahy." : e instanceof ApiError && e.status === 503
        ? "Napojení na eRecept / ePoukaz není nastavené, objednávka nebyla odeslána (docs/25)." : (e as Error).message);
      check();
    }
    setBusy(false);
  }

  const set = (code: string, patch: Partial<Line>) => setLines((l) => ({ ...l, [code]: { ...l[code], ...patch } }));
  const back = <Link href={`/pacienti/${patientId}`} className="inline-flex min-h-10 items-center gap-1 text-[0.92rem] font-semibold text-primary hover:underline"><ChevronLeft aria-hidden="true" className="size-4" /><PatientName id={patientId} /></Link>;

  if (error && !draft) return <ErrorBox error={error} />;
  if (!draft) return <Loading />;

  if (sent) return (
    <div className="space-y-6">
      <PageHeader back={back} title="Objednávka odeslána" sub={<><PatientName id={patientId} display={draft.patient_display} /> ({draft.patient_display}). ePoukaz {sent.external_id}.</>} />
      <SimDot show={sent.provider === "sim"} />
      <Card title="Souhrn" description="Každá položka má vlastní ePoukaz (jeden poukaz = jeden zdravotnický prostředek).">
        <ul className="list-disc pl-5">{sent.items.map((i) => {
          const p = sent.poukazy?.find((x) => x.code === i.code);
          return <li key={i.code}>{i.label} {i.qty}×{i.size ? `, velikost ${i.size}` : ""}{p && <> · <Link className="font-semibold text-primary underline" href={`/pacienti/${patientId}/epoukaz?id=${p.id}`}>ePoukaz {p.number}</Link></>}</li>;
        })}</ul>
        <p className="mt-3 text-[0.92rem] text-muted">Potvrzené výstrahy: {sent.warnings.length || "žádné"}. Zapsáno do {sent.stored === "fhir" ? "FHIR" : "fronty, zapíše se po obnovení FHIR"}.</p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Link href={`/pacienti/${patientId}`} className="inline-flex min-h-11 items-center rounded-md bg-primary px-4 font-semibold text-white">Zpět na pacienta</Link>
        </div>
      </Card>
    </div>
  );

  return (
    <div className="space-y-6">
      <PageHeader back={back} title="Objednávka pomůcek (ePoukaz)"
        sub={<><PatientName id={patientId} display={draft.patient_display} /> ({draft.patient_display}). Předvyplněno z dat pacienta, zkontrolujte a odešlete.<SimDot show={draft.provider === "sim"} /></>} />
      <ErrorBox error={error} />

      <Card title="Položky" description="Předvybrané jsou pomůcky, na které má pacient nárok (maska, filtry, hadice 1× ročně, zvlhčovač 1× za 2 roky).">
        <ul className="divide-y divide-line">
          {draft.items.map((i) => {
            const l = lines[i.code];
            return (
              <li key={i.code} className="flex flex-wrap items-center gap-x-5 gap-y-2 py-3">
                <label className="flex min-h-11 min-w-56 flex-1 items-center gap-3 font-semibold">
                  <input type="checkbox" className="size-5" checked={l?.selected ?? false} onChange={(e) => set(i.code, { selected: e.target.checked })} data-testid={`order-item-${i.code}`} />
                  {i.label}
                </label>
                <span className="w-full text-[0.88rem] text-muted sm:order-last" data-testid={`order-last-${i.code}`}>
                  {i.last ? <>Naposledy objednáno {czDate(i.last.date)}{i.last.qty > 1 ? `, ${i.last.qty}×` : ""}{i.last.size ? `, velikost ${i.last.size}` : ""}{i.last.number ? `, ePoukaz ${i.last.number}` : ""}.</> : "V historii zatím není objednáno."}
                </span>
                <span className="text-[0.9rem]">
                  {i.component ? <StatusDot tone={i.entitled_now ? "ok" : "warn"}>{i.entitled_now ? "nárok je" : `nárok od ${czDate(i.due)}`}</StatusDot> : <span className="text-muted">přístroj</span>}
                </span>
                <label className="flex items-center gap-2 text-[0.9rem] text-muted">počet
                  <input type="number" min={1} max={9} value={l?.qty ?? 1} disabled={!l?.selected} onChange={(e) => set(i.code, { qty: Math.max(0, Number(e.target.value) || 0) })}
                    className="h-10 w-16 rounded-md border border-line bg-white px-2 text-foreground" aria-label={`Počet: ${i.label}`} />
                </label>
                {i.code === "maska" && (
                  <label className="flex items-center gap-2 text-[0.9rem] text-muted">velikost
                    <select value={l?.size ?? ""} disabled={!l?.selected} onChange={(e) => set(i.code, { size: e.target.value })} data-testid="order-mask-size"
                      className="h-10 rounded-md border border-line bg-white px-2 text-foreground">
                      <option value="">neuvedeno</option>
                      {draft.mask_sizes.map((s) => <option key={s} value={s}>{s}</option>)}
                    </select>
                  </label>
                )}
              </li>
            );
          })}
        </ul>
      </Card>

      <Card title="Odůvodnění" description="Sestavené z diagnózy, přístroje a adherence. Můžete upravit.">
        <textarea value={justification} onChange={(e) => setJustification(e.target.value)} rows={4} aria-label="Odůvodnění"
          className="w-full rounded-md border border-line bg-white p-3 text-[0.95rem] leading-relaxed" />
      </Card>

      <Card title={warnings === null ? "Kontrola objednávky" : warnings.length ? `Výstrahy ke kontrole (${warnings.length})` : "Kontrola objednávky"}
        description="Systém kontroluje, zda objednávka dává smysl. Každou výstrahu potvrďte, jinak objednávku nejde odeslat.">
        {items.length === 0 ? <p className="text-muted">Vyberte položky, kontrola proběhne hned.</p> : warnings === null || !upToDate ? <Loading what="Kontroluji…" /> : warnings.length === 0 ? (
          <p className="font-semibold text-ok" role="status">V pořádku, žádné výstrahy.</p>
        ) : (
          <ul className="space-y-2" data-testid="order-warnings">
            {warnings.map((w) => (
              <li key={w.key} role="alert" className={`flex flex-wrap items-center gap-3 rounded-md border-l-4 px-4 py-3 ${SEV[w.severity].cls}`}>
                <TriangleAlert aria-hidden="true" className="size-5 shrink-0" />
                <p className="min-w-60 flex-1"><span className="font-semibold">{SEV[w.severity].label} závažnost.</span> {w.text}</p>
                <label className="flex min-h-11 items-center gap-2 rounded-md bg-white px-3 font-semibold ring-1 ring-inset ring-line">
                  <input type="checkbox" className="size-5" checked={acked.has(w.key)} data-testid={`ack-${w.key}`}
                    onChange={(e) => setAcked((a) => { const n = new Set(a); if (e.target.checked) n.add(w.key); else n.delete(w.key); return n; })} />
                  Beru na vědomí
                </label>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <div className="flex flex-wrap items-center gap-4">
        <Button onClick={send} disabled={!canSend}>{busy ? "Odesílám…" : "Odeslat ePoukaz"}</Button>
        {pending.length > 0 && <p className="font-semibold text-warn" role="status">Potvrďte ještě {pending.length === 1 ? "1 výstrahu" : pending.length < 5 ? `${pending.length} výstrahy` : `${pending.length} výstrah`}.</p>}
        {items.length === 0 && <p className="text-muted">Vyberte aspoň jednu položku.</p>}
      </div>

      {draft.history.length > 0 && (
        <Card title="Historie objednávek" description="Podle ní se předvybírají položky a počítá další nárok.">
          <ul className="divide-y divide-line text-[0.95rem]" data-testid="order-history">
            {draft.history.map((h, k) => (
              <li key={k} className="flex flex-wrap gap-x-4 py-2">
                <span className="tabular-nums text-muted">{czDate(h.date)}</span>
                <span className="font-semibold">{h.code}{h.qty > 1 ? ` ${h.qty}×` : ""}{h.size ? `, velikost ${h.size}` : ""}</span>
                <span className="text-muted">{h.number ? `ePoukaz ${h.number}` : "bez čísla"}</span>
                {h.epoukaz_id && <Link className="text-primary underline" href={`/pacienti/${patientId}/epoukaz?id=${h.epoukaz_id}`}>otevřít</Link>}
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
