"use client";

// Tvorba dokumentu: lékař poskládá zprávu z bloků vytvořených z dat pacienta (ESS, diagnostika, PAP, tabulky
// z vyšetření…), bloky upraví, seřadí a celé to zkopíruje do NIS. Žádné přepisování čísel ručně.
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, ChevronLeft, ClipboardCopy, Download, Eye, FilePlus2, Plus, Printer, RotateCcw, Trash2, X } from "lucide-react";
import { Button, Card, ErrorBox, Loading, PageHeader } from "@/components/ui";
import { ApiError, api, postJson } from "@/lib/api";
import {
  DAYS_CHOICES, DEFAULT_OPTIONS, DETAIL_CS, PRESETS, availableBlocks, composeDocument, czDate, freeBlock, fromPreset, newUid,
  type DocBlock, type DocOptions, type DocSources,
} from "@/lib/document-blocks";
import { MOCK_REPORT_ID, getReport } from "@/lib/reports";
import type { Night, PapSummary, PatientDetail, Report, Series, TimelineEvent } from "@/lib/types";

type Saved = { title: string; date: string; blocks: DocBlock[]; opts?: DocOptions };
const storageKey = (id: string) => `sf-doc-${id}`;
const todayIso = () => new Date().toISOString().slice(0, 10);

/** Tabulky z posledních zpráv pacienta (import Nox → zpráva). Offline: vzorová zpráva S001. */
async function loadTables(id: string): Promise<DocSources["tables"]> {
  const out: DocSources["tables"] = [];
  try {
    const list = await api<{ id: string; title: string }[]>(`/patients/${id}/reports`);
    // tři poslední zprávy najednou, ne jedna po druhé (bez zbytečného čekání)
    const fulls = await Promise.all(list.slice(-3).reverse().map((r) => api<Report>(`/reports/${r.id}`).catch(() => null)));
    for (const full of fulls) full?.tables.forEach((t) => out.push({ reportTitle: full.title, table: t }));
  } catch { /* backend bez seznamu zpráv */ }
  if (!out.length && id === "S001") {
    const { report } = await getReport(MOCK_REPORT_ID);
    report?.tables.forEach((t) => out.push({ reportTitle: report.title, table: t }));
  }
  return out;
}

export function DocumentBuilder({ patientId }: { patientId: string }) {
  const [sources, setSources] = useState<DocSources | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [title, setTitle] = useState("Lékařská zpráva");
  const [date, setDate] = useState(todayIso);
  const [blocks, setBlocks] = useState<DocBlock[]>([]);
  const [opts, setOpts] = useState<DocOptions>(DEFAULT_OPTIONS);
  // data z přístroje za zvolené období (souhrn a noci se načítají znovu při změně období)
  const [pap, setPap] = useState<{ days: number; summary: PapSummary | null; nights: Night[] } | null>(null);
  const [restored, setRestored] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [preview, setPreview] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState<{ id: string; title: string; date: string; created_at: string; stored: string | null }[]>([]);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const patient = await api<PatientDetail>(`/patients/${patientId}`);
        const [obs, summary, nights, timeline, tables] = await Promise.all([
          api<Series>(`/patients/${patientId}/observations?code=ess-total,ahi,bmi`).catch(() => null),
          api<PapSummary>(`/patients/${patientId}/pap/summary?days=30`).catch(() => null),
          api<Night[]>(`/patients/${patientId}/pap/nightly?days=30`).catch(() => [] as Night[]),
          api<TimelineEvent[]>(`/patients/${patientId}/timeline`).catch(() => [] as TimelineEvent[]),
          loadTables(patientId),
        ]);
        if (!alive) return;
        setSources({ patient, obs, summary, nights, timeline, tables });
        // Rozpracovaný dokument přežije obnovení stránky (jen v tomto prohlížeči, data jsou pseudonymizovaná).
        try {
          const raw = localStorage.getItem(storageKey(patientId));
          if (raw) {
            const saved = JSON.parse(raw) as Saved;
            setTitle(saved.title); setDate(saved.date); setBlocks(saved.blocks);
            if (saved.opts) setOpts(saved.opts);
          }
        } catch { /* poškozený koncept ignorovat */ }
        setRestored(true);
      } catch (e) {
        if (alive) setError(e instanceof Error ? e.message : String(e));
      }
    })();
    return () => { alive = false; };
  }, [patientId]);

  useEffect(() => {
    if (!restored) return;
    if (blocks.length) localStorage.setItem(storageKey(patientId), JSON.stringify({ title, date, blocks, opts } satisfies Saved));
    else localStorage.removeItem(storageKey(patientId));
  }, [restored, patientId, title, date, blocks, opts]);

  useEffect(() => {
    let alive = true;
    Promise.all([
      api<PapSummary>(`/patients/${patientId}/pap/summary?days=${opts.days}`).catch(() => null),
      api<Night[]>(`/patients/${patientId}/pap/nightly?days=${opts.days}`).catch(() => [] as Night[]),
    ]).then(([summary, nights]) => { if (alive) setPap({ days: opts.days, summary, nights }); });
    return () => { alive = false; };
  }, [patientId, opts.days]);

  const available = useMemo(() => (sources
    ? availableBlocks({ ...sources, ...(pap ? { summary: pap.summary, nights: pap.nights } : {}), opts })
    : []), [sources, pap, opts]);
  // bloky z dat, které lékař neupravil, se odvozují z aktuálních dat (změna období nebo podrobnosti je hned přepočítá);
  // upravené bloky a vlastní text zůstávají, jak je lékař napsal
  const view = useMemo(() => blocks.map((b) => {
    if (b.kind === "volny" || b.edited) return b;
    const fresh = available.find((x) => x.kind === b.kind);
    return fresh ? { ...b, text: fresh.text, title: b.title === fresh.title || !b.titleEdited ? fresh.title : b.title } : b;
  }), [blocks, available]);
  const text = useMemo(() => composeDocument(title, date, view), [title, date, view]);
  const usedKinds = useMemo(() => new Set(blocks.map((b) => b.kind)), [blocks]);
  // vložené bloky v nabídce nejsou: po odebrání z dokumentu se tam vrátí
  const groups = useMemo(() => {
    const m = new Map<string, DocBlock[]>();
    for (const b of available) if (!usedKinds.has(b.kind)) m.set(b.group, [...(m.get(b.group) ?? []), b]);
    return [...m.entries()];
  }, [available, usedKinds]);
  const loadSaved = useCallback(() => {
    api<typeof saved>(`/patients/${patientId}/documents`).then(setSaved).catch(() => setSaved([]));
  }, [patientId]);
  useEffect(loadSaved, [loadSaved]);

  /** Uložení do záznamu pacienta (FHIR DocumentReference) až po prohlédnutí finálního textu v náhledu. */
  async function saveToRecord() {
    setSaving(true);
    try {
      const r = await postJson<{ id: string; stored: string }>(`/patients/${patientId}/documents`, { title, date, text });
      setPreview(false);
      setMsg({ ok: true, text: r.stored === "fhir" ? `Uloženo do záznamu pacienta (FHIR, ${r.id}).`
        : `Uloženo (${r.id}). FHIR server je teď nedostupný, záznam se do FHIR dopíše automaticky.` });
      loadSaved();
    } catch (e) {
      setMsg({ ok: false, text: `Uložení se nepodařilo${e instanceof ApiError ? ` (${e.message})` : ""}. Dokument zůstává rozpracovaný.` });
      setPreview(false);
    }
    setSaving(false);
  }
  useEffect(() => {
    if (!preview) return;
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setPreview(false); };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [preview]);

  const insert = (b: DocBlock) => { setBlocks((bs) => [...bs, { ...b, uid: newUid(), edited: false }]); setMsg(null); };
  const update = (uid: string, patch: Partial<DocBlock>) => setBlocks((bs) => bs.map((b) => (b.uid === uid ? { ...b, ...patch } : b)));
  const remove = (uid: string) => setBlocks((bs) => bs.filter((b) => b.uid !== uid));
  const move = (uid: string, dir: -1 | 1) => setBlocks((bs) => {
    const i = bs.findIndex((b) => b.uid === uid);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= bs.length) return bs;
    const n = [...bs]; [n[i], n[j]] = [n[j], n[i]]; return n;
  });
  const refresh = (b: DocBlock) => {
    const fresh = available.find((a) => a.kind === b.kind);
    if (fresh) update(b.uid, { text: fresh.text, title: fresh.title, edited: false });
  };
  const startPreset = (id: string) => {
    const p = PRESETS.find((x) => x.id === id);
    setBlocks(fromPreset(id, available));
    if (p && p.id !== "prazdny") setTitle(p.label === "Kontrola PAP" ? "Zpráva o ambulantní kontrole PAP" : p.label);
    setMsg(null);
  };
  const reset = () => {
    if (!window.confirm("Smazat rozpracovaný dokument a začít znovu?")) return;
    setBlocks([]); setTitle("Lékařská zpráva"); setDate(todayIso()); setMsg(null);
  };

  const copy = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(text);
      setMsg({ ok: true, text: "Zkopírováno. Vložte do NIS v neproporcionálním písmu." });
    } catch {
      setMsg({ ok: false, text: "Prohlížeč nepovolil kopírování. Označte text v náhledu a zkopírujte ho ručně." });
    }
  }, [text]);
  const download = () => {
    const url = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: `${patientId}-${date}-dokument.txt` });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000); // Safari zruší stahování, když se URL uvolní hned
  };
  const print = () => {
    const w = window.open("", "_blank", "noopener=no,width=820,height=900");
    if (!w) { setMsg({ ok: false, text: "Prohlížeč zablokoval okno pro tisk." }); return; }
    const pre = w.document.createElement("pre");
    pre.textContent = text;
    pre.style.cssText = "font: 12px/1.45 ui-monospace, Menlo, Consolas, monospace; white-space: pre-wrap; margin: 24px;";
    w.document.title = title;
    w.document.body.appendChild(pre);
    w.focus(); w.print();
  };

  if (error && !sources) return <ErrorBox error={error} />;
  if (!sources) return <Loading what="Načítám data pacienta…" />;
  const p = sources.patient;

  return (
    <div className="space-y-6">
      <PageHeader
        back={<Link href={`/pacienti/${patientId}`} className="inline-flex min-h-10 items-center gap-1 text-[0.92rem] font-semibold text-primary hover:underline"><ChevronLeft aria-hidden="true" className="size-4" />{p.display}</Link>}
        title="Tvorba dokumentu"
        sub="Vyberte údaje z dat pacienta, doplňte vlastní text a hotový dokument zkopírujte do NIS. Čísla se nepřepisují ručně."
      />
      {msg && <p role={msg.ok ? "status" : "alert"} className={`rounded-lg px-4 py-3 text-[15px] font-medium ${msg.ok ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-800"}`}>{msg.text}</p>}

      <div className="flex flex-wrap items-start gap-5">
        {/* Nabídka bloků z dat */}
        <aside aria-label="Údaje pacienta k vložení" className="flex min-w-0 flex-1 basis-72 flex-col gap-4 lg:sticky lg:top-4 lg:max-h-[calc(100dvh-2rem)] lg:overflow-y-auto">
          <Card title="Údaje k vložení" description="Kliknutím vložíte blok na konec dokumentu. Vložené bloky z nabídky zmizí, po odebrání se vrátí.">
            <div className="flex flex-col gap-5">
              {groups.length === 0 && <p className="text-[0.9rem] text-muted">Všechny údaje z dat jsou v dokumentu.</p>}
              {groups.map(([group, items]) => (
                <div key={group}>
                  <h3 className="mb-2 text-[0.85rem] font-semibold uppercase tracking-wide text-muted">{group}</h3>
                  <ul className="flex flex-col gap-2">
                    {items.map((b) => (
                      <li key={b.uid}>
                        <button type="button" onClick={() => insert(b)}
                          className="group flex w-full items-start gap-3 rounded-lg border border-line bg-white p-3 text-left transition hover:border-primary hover:bg-primary-soft">
                          <Plus aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-primary" />
                          <span className="min-w-0 flex-1">
                            <span className="flex items-center justify-between gap-2 font-semibold">
                              {b.title}
                            </span>
                            <span className="mt-1 line-clamp-2 whitespace-pre-line font-mono text-[0.75rem] leading-snug text-muted">{b.text}</span>
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
              <Button variant="secondary" onClick={() => insert(freeBlock())}><FilePlus2 aria-hidden="true" className="size-4" />Vlastní text</Button>
            </div>
          </Card>
        </aside>

        {/* Skládaný dokument */}
        <section aria-label="Dokument" className="flex min-w-0 flex-[999_1_520px] flex-col gap-4">
          <div role="toolbar" aria-label="Akce s dokumentem" className="sticky top-2 z-10 flex flex-wrap items-center gap-2 rounded-[var(--radius-card)] border border-line/70 bg-white/95 p-3 shadow-[var(--shadow-card)] backdrop-blur">
            <Button onClick={() => setPreview(true)} disabled={!blocks.length}><Eye aria-hidden="true" className="size-4" />Náhled a uložení</Button>
            <Button variant="secondary" onClick={copy} disabled={!blocks.length}><ClipboardCopy aria-hidden="true" className="size-4" />Kopírovat do NIS</Button>
            <Button variant="secondary" onClick={print} disabled={!blocks.length}><Printer aria-hidden="true" className="size-4" />Tisk</Button>
            <Button variant="secondary" onClick={download} disabled={!blocks.length}><Download aria-hidden="true" className="size-4" />Stáhnout text</Button>
            {blocks.length > 0 && <Button variant="ghost" onClick={reset}><RotateCcw aria-hidden="true" className="size-4" />Začít znovu</Button>}
            <span className="ml-auto text-[0.85rem] text-muted">{blocks.length ? `${blocks.length} bloků · koncept uložen v tomto prohlížeči` : "Dokument je prázdný"}</span>
          </div>
          <Card title="Rozsah a podrobnost dat" description="Za jaké období a jak podrobně se vloží data z přístroje, dotazníků a časové osy. Bloky, které jste ručně upravili, se nemění.">
            <div className="flex flex-wrap items-end gap-x-6 gap-y-3" data-testid="doc-options">
              <label className="flex flex-col gap-1 text-[0.9rem] font-semibold">Období
                <select value={opts.days} onChange={(e) => setOpts((o) => ({ ...o, days: Number(e.target.value) as DocOptions["days"] }))}
                  data-testid="doc-days" className="h-11 rounded-lg border border-line bg-white px-3 text-[1rem] font-normal">
                  {DAYS_CHOICES.map((d) => <option key={d} value={d}>posledních {d} dní</option>)}
                </select>
              </label>
              <fieldset className="flex flex-col gap-1">
                <legend className="mb-1 text-[0.9rem] font-semibold">Podrobnost</legend>
                <div role="radiogroup" className="inline-flex rounded-lg border border-line bg-white p-1">
                  {(Object.keys(DETAIL_CS) as DocOptions["detail"][]).map((d) => (
                    <button key={d} type="button" role="radio" aria-checked={opts.detail === d} onClick={() => setOpts((o) => ({ ...o, detail: d }))}
                      className={`min-h-9 rounded-md px-4 text-[0.92rem] font-semibold ${opts.detail === d ? "bg-primary text-white" : "text-muted hover:text-foreground"}`}>{DETAIL_CS[d]}</button>
                  ))}
                </div>
              </fieldset>
            </div>
          </Card>
          <Card>
            <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
              <label className="flex flex-col gap-1 text-[0.9rem] font-semibold">Název dokumentu
                <input value={title} onChange={(e) => setTitle(e.target.value)} className="h-11 rounded-lg border border-line bg-white px-3 text-[1rem] font-normal" />
              </label>
              <label className="flex flex-col gap-1 text-[0.9rem] font-semibold">Datum
                <input type="date" value={date} onChange={(e) => setDate(e.target.value || todayIso())} className="h-11 rounded-lg border border-line bg-white px-3 text-[1rem] font-normal" />
              </label>
            </div>
          </Card>

          {blocks.length === 0 ? (
            <Card title="Čím začít?" description="Předvolba vloží obvyklé bloky. Potom je můžete upravit, přesunout nebo smazat.">
              <div className="flex flex-wrap gap-2">
                {PRESETS.map((pr) => <Button key={pr.id} variant={pr.id === (p.on_pap ? "kontrola" : "diagnostika") ? "primary" : "secondary"} onClick={() => startPreset(pr.id)}>{pr.label}</Button>)}
              </div>
            </Card>
          ) : (
            <ol className="flex flex-col gap-3">
              {view.map((b, i) => {
                const fromData = b.kind !== "volny";
                return (
                  <li key={b.uid}>
                    <Card className={fromData ? "" : "!border-dashed"}>
                      <div className="mb-2 flex flex-wrap items-center gap-2">
                        <label className="sr-only" htmlFor={`t-${b.uid}`}>Nadpis bloku</label>
                        <input id={`t-${b.uid}`} value={b.title} onChange={(e) => update(b.uid, { title: e.target.value, titleEdited: true })}
                          className="h-10 min-w-0 flex-1 rounded-lg border border-transparent bg-transparent px-2 text-[1.05rem] font-bold hover:border-line focus:border-line" />
                        <span className="flex items-center gap-0.5">
                          <IconBtn label="Posunout nahoru" onClick={() => move(b.uid, -1)} disabled={i === 0}><ArrowUp className="size-4" /></IconBtn>
                          <IconBtn label="Posunout dolů" onClick={() => move(b.uid, 1)} disabled={i === blocks.length - 1}><ArrowDown className="size-4" /></IconBtn>
                          {fromData && b.edited && <IconBtn label="Vrátit text z dat" onClick={() => refresh(b)}><RotateCcw className="size-4" /></IconBtn>}
                          <IconBtn label="Odebrat blok" onClick={() => remove(b.uid)} danger><Trash2 className="size-4" /></IconBtn>
                        </span>
                      </div>
                      <label className="sr-only" htmlFor={`x-${b.uid}`}>Text bloku {b.title}</label>
                      <textarea id={`x-${b.uid}`} value={b.text} placeholder="Napište text…"
                        onChange={(e) => update(b.uid, { text: e.target.value, edited: fromData ? true : b.edited })}
                        rows={Math.max(3, b.text.split("\n").length + 1)}
                        className={`w-full resize-y rounded-lg border border-line bg-white p-3 leading-relaxed ${b.mono ? "font-mono text-[0.8rem]" : "text-[15px]"}`} />
                      <p className="mt-1.5 text-[0.8rem] text-muted">
                        {fromData ? <>Z dat: {b.source}{b.edited && <strong className="ml-2 font-semibold text-warn">upraveno lékařem</strong>}</> : "Vlastní text lékaře"}
                      </p>
                    </Card>
                  </li>
                );
              })}
            </ol>
          )}
          {blocks.length > 0 && (
            <details className="rounded-[var(--radius-card)] border border-line/70 bg-white p-5 shadow-[var(--shadow-card)]">
              <summary className="cursor-pointer text-[1.05rem] font-semibold">Náhled textu pro NIS ({czDate(date)})</summary>
              <pre tabIndex={0} aria-label="Náhled textu dokumentu" className="mt-3 max-h-[32rem] overflow-auto whitespace-pre font-mono text-[12px] leading-relaxed">{text}</pre>
            </details>
          )}
          {saved.length > 0 && (
            <Card title={`Uložené dokumenty (${saved.length})`} description="V záznamu pacienta (FHIR DocumentReference).">
              <ul className="divide-y divide-line">
                {saved.map((d) => (
                  <li key={d.id} className="flex flex-wrap items-baseline justify-between gap-2 py-2 text-[0.92rem]">
                    <span><strong className="font-semibold">{d.title}</strong> <span className="text-muted">({czDate(d.date)})</span></span>
                    <span className="text-muted">{d.id}{d.stored === "outbox" ? " · čeká na FHIR" : ""}</span>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </section>

      </div>

      {preview && (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto overscroll-contain bg-black/40 p-3 sm:p-8" onMouseDown={(e) => { if (e.target === e.currentTarget) setPreview(false); }}>
          <div role="dialog" aria-modal="true" aria-labelledby="doc-preview-title" data-testid="doc-preview" className="w-full max-w-4xl rounded-lg bg-white">
            <div className="flex items-start justify-between gap-3 border-b border-line px-5 py-4">
              <div>
                <h2 id="doc-preview-title" className="text-[1.15rem] font-semibold">Náhled finálního dokumentu</h2>
                <p className="text-[0.9rem] text-muted">Takto se dokument uloží do záznamu pacienta. Zkontrolujte text, potom potvrďte.</p>
              </div>
              <button type="button" onClick={() => setPreview(false)} aria-label="Zavřít náhled" className="inline-flex size-10 items-center justify-center rounded-md hover:bg-surface"><X className="size-5" /></button>
            </div>
            <pre tabIndex={0} aria-label="Finální text dokumentu" data-testid="doc-preview-text" className="max-h-[60vh] overflow-auto whitespace-pre-wrap px-5 py-4 font-mono text-[13px] leading-relaxed">{text}</pre>
            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line px-5 py-4">
              <Button variant="ghost" onClick={() => setPreview(false)}>Zpět k úpravám</Button>
              <Button variant="secondary" onClick={copy}><ClipboardCopy aria-hidden="true" className="size-4" />Kopírovat do NIS</Button>
              <Button onClick={saveToRecord} disabled={saving}>{saving ? "Ukládám…" : "Potvrdit a uložit do záznamu"}</Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function IconBtn({ label, onClick, disabled, danger, children }: { label: string; onClick: () => void; disabled?: boolean; danger?: boolean; children: React.ReactNode }) {
  return (
    <button type="button" aria-label={label} title={label} onClick={onClick} disabled={disabled}
      className={`inline-flex size-10 items-center justify-center rounded-lg transition disabled:opacity-30 ${danger ? "text-bad hover:bg-bad-soft" : "text-muted hover:bg-surface hover:text-foreground"}`}>
      {children}
    </button>
  );
}
