"use client";

// Editor zprávy (issue #37): sekce, AI návrh odlišený a potvrzovaný lékařem, kopírování do AMIS, odeslání do NIS.
import Link from "next/link";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Maximize2, Sparkles, X } from "@/components/icons";
import { AiBadge, Card } from "@/components/ui";
import { aiDraft, composeMono, EXPORT_FORMATS, exportUrl, finalize, monoTable, getReport, saveSections, send, type Report } from "@/lib/reports";
import { SimDot } from "@/components/sim-dot";

/** Textové pole v náhledu zprávy, které roste s obsahem (jako odstavec v textovém editoru). */
function AutoText({ value, onChange, readOnly, label }: { value: string; onChange: (v: string) => void; readOnly: boolean; label: string }) {
  const ref = useRef<HTMLTextAreaElement | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [value]);
  return (
    <textarea ref={ref} aria-label={label} value={value} readOnly={readOnly} rows={1} onChange={(e) => onChange(e.target.value)}
      className="block w-full resize-none overflow-hidden rounded-sm border-0 bg-transparent p-0 text-[1rem] leading-relaxed outline-none focus:bg-primary-soft/40 focus:ring-2 focus:ring-primary/30 read-only:focus:bg-transparent read-only:focus:ring-0" />
  );
}

export function ReportEditor({ reportId }: { reportId: string }) {
  const [state, setState] = useState<{ report: Report | null; sim: boolean } | null>(null);
  const [report, setReport] = useState<Report | null>(null);
  const [accepted, setAccepted] = useState<Set<string>>(new Set());
  const [nis, setNis] = useState<"nis-a" | "nis-b">("nis-a");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmIncomplete, setConfirmIncomplete] = useState(false);
  const [doc, setDoc] = useState(false); // celoobrazovkový upravitelný náhled (finalizace)
  const [me, setMe] = useState<string>("");
  useEffect(() => {
    fetch("/api/auth/me", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((m) => { if (m?.label) setMe(m.label); }).catch(() => undefined);
  }, []);

  useEffect(() => {
    getReport(reportId).then((s) => { setState(s); setReport(s.report); });
  }, [reportId]);

  const patientId = report?.patient_id ?? "";
  const display = useMemo(() => patientId, [patientId]);
  const mono = useMemo(() => (report ? composeMono(report, display) : ""), [report, display]);
  if (!state) return <div className="text-muted">Načítám zprávu…</div>;
  if (!report) {
    return (
      <div className="flex flex-col gap-3">
        <Link href="/pacienti" className="inline-flex min-h-11 items-center text-sm font-semibold text-primary">← Pacienti</Link>
        <p className="text-muted">Zpráva nebyla nalezena (vzorová zpráva existuje jen pro S001).</p>
      </div>
    );
  }

  const final = report.status === "final";
  const pendingAi = report.sections.filter((s) => s.ai && !accepted.has(s.key));
  const blocking = report.warnings.filter((w) => w.blocking);
  const edit = (key: string, text: string) =>
    setReport((r) => r && { ...r, sections: r.sections.map((s) => (s.key === key ? { ...s, text, edited: true } : s)) });

  async function run(fn: () => Promise<string>) {
    setBusy(true); setMsg(null);
    try { setMsg({ ok: true, text: await fn() }); } catch (e) {
      const m = e instanceof Error && e.message && !e.message.startsWith("HTTP") ? e.message : "Akce se nepodařila, zkuste to znovu.";
      setMsg({ ok: false, text: m });
    }
    setBusy(false);
  }

  const copy = () => run(async () => {
    await navigator.clipboard.writeText(mono);
    return "Zkopírováno. Vložte do AMIS v neproporcionálním písmu.";
  });
  const doFinalize = () => run(async () => {
    if (!report || !state) return "";
    await saveSections(report, state.sim);
    await finalize(report, me || "Lékař", state.sim, confirmIncomplete);
    setReport({ ...report, status: "final" });
    return "Zpráva finalizována, upravit ji už nelze.";
  });
  const doDraft = (key: string) => run(async () => {
    if (!report || !state) return "";
    const r = await aiDraft(report, [key], state.sim);
    setReport(r);
    setAccepted((a) => { const n = new Set(a); n.delete(key); return n; });
    return "AI návrh je připravený. Zkontrolujte ho a potvrďte, jinak zprávu nejde finalizovat.";
  });
  // Podepsat a odeslat z náhledu: uloží úpravy, finalizuje (podpis lékaře) a odešle do vybraného NIS
  const doSignSend = () => run(async () => {
    if (!report || !state) return "";
    if (!final) {
      await saveSections(report, state.sim);
      await finalize(report, me || "Lékař", state.sim, confirmIncomplete);
      setReport({ ...report, status: "final" });
    }
    const d = await send(report, nis, state.sim);
    setDoc(false);
    return `Zpráva podepsána a odeslána do ${d.nis}: ${d.status}.`;
  });
  const doSend = () => run(async () => {
    if (!report || !state) return "";
    const d = await send(report, nis, state.sim);
    return `Odesláno do ${d.nis}: ${d.status}.`;
  });

  return (
    <div className="flex flex-col gap-5">
      <div>
        <Link href={`/pacienti/${patientId}`} className="inline-flex min-h-11 items-center text-sm font-semibold text-primary hover:underline">← {patientId}</Link>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-[1.85rem] font-bold">{report.title}</h1>
          <span className={`rounded-full px-3 py-1 text-[0.85rem] font-semibold ${final ? "bg-ok-soft text-ok" : "bg-warn-soft text-warn"}`}>{final ? "Finální, podepsaná" : "Koncept"}</span>
        </div>
        <p className="mt-1 text-sm text-muted">{patientId} · šablona {report.template}</p>
        <SimDot show={state.sim} />
      </div>

      {report.warnings.map((w, i) => (
        <p key={i} role="alert" className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-[15px] text-amber-900">{w.text}</p>
      ))}
      {msg && <p role={msg.ok ? "status" : "alert"} className={`rounded-lg px-4 py-3 text-[15px] font-medium ${msg.ok ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-800"}`}>{msg.text}</p>}

      <div className="flex flex-wrap items-start gap-5">
        <div className="flex min-w-0 flex-[999_1_460px] flex-col gap-4">
          {report.sections.map((s) => {
            const aiPending = s.ai && !accepted.has(s.key);
            return (
              <Card key={s.key} className={s.ai ? `!border-ai ${aiPending ? "!border-dashed !bg-ai-soft" : ""}` : ""}>
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <label htmlFor={`sec-${s.key}`} className="flex items-center gap-2 text-[1.05rem] font-bold">
                    {s.title}
                    {s.ai && (aiPending ? <AiBadge /> : <span className="rounded-full bg-ai-soft px-2.5 py-0.5 text-[0.8rem] font-semibold text-ai">AI návrh potvrzen lékařem</span>)}
                  </label>
                  {!final && (
                    <span className="flex items-center gap-1">
                      {aiPending && (
                        <button type="button" onClick={() => setAccepted((a) => new Set(a).add(s.key))}
                          className="min-h-10 rounded-lg bg-ai px-3.5 text-[0.9rem] font-semibold text-white hover:brightness-110">Potvrdit</button>
                      )}
                      {s.key !== "vysetreni" && !state.sim && !aiPending && (
                        <button type="button" onClick={() => doDraft(s.key)} disabled={busy}
                          className="inline-flex min-h-10 items-center gap-1.5 rounded-lg px-3 text-[0.9rem] font-semibold text-ai hover:bg-ai-soft disabled:opacity-40">
                          <Sparkles aria-hidden="true" className="size-4" />Návrh AI
                        </button>
                      )}
                    </span>
                  )}
                </div>
                <textarea
                  id={`sec-${s.key}`} value={s.text} readOnly={final} onChange={(e) => edit(s.key, e.target.value)} rows={Math.max(3, Math.ceil(s.text.length / 90) + 1)}
                  className="w-full resize-y rounded-lg border border-line bg-white p-3 text-[15px] leading-relaxed read-only:bg-surface"
                />
                {s.key === "vysetreni" && report.tables.length > 0 && (
                  <div className="mt-3 flex flex-col gap-3">
                    {report.tables.map((t) => (
                      <pre key={t.key} tabIndex={0} aria-label={t.title} className="overflow-x-auto rounded-lg bg-surface p-3 font-mono text-xs leading-relaxed">{monoTable(t)}</pre>
                    ))}
                  </div>
                )}
              </Card>
            );
          })}
        </div>

        <aside aria-label="Akce a náhled zprávy" className="sticky top-4 flex min-w-0 flex-1 basis-72 flex-col gap-4">
          <Card title="Akce">
            <div className="flex flex-col gap-2.5">
              <button type="button" onClick={copy} disabled={busy} className="h-11 rounded-lg border border-primary text-sm font-semibold text-primary hover:bg-surface disabled:opacity-50">Kopírovat do AMIS (text)</button>
              <button type="button" onClick={() => setDoc(true)} data-testid="report-open-doc" className="h-11 rounded-lg bg-primary text-sm font-semibold text-white hover:opacity-85">{final ? "Otevřít náhled zprávy" : "Potvrdit a finalizovat"}</button>
              {!state.sim && (
                <div className="flex flex-wrap items-center gap-1.5 text-sm" aria-label="Stáhnout zprávu">
                  <span className="font-semibold text-muted">Stáhnout:</span>
                  {EXPORT_FORMATS.map(([k, l]) => (
                    <a key={k} href={exportUrl(report.id, k)} download className="inline-flex min-h-9 items-center rounded-md border border-line px-3 font-semibold text-primary hover:bg-surface">{l}</a>
                  ))}
                </div>
              )}
              {blocking.length > 0 && !final && (
                <label className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
                  <input type="checkbox" checked={confirmIncomplete} onChange={(e) => setConfirmIncomplete(e.target.checked)} className="mt-0.5 size-5" />
                  Beru na vědomí chybějící podklady ({blocking.length}) a zprávu přesto finalizuji.
                </label>
              )}
              {pendingAi.length > 0 && !final && <p className="rounded-lg border border-dashed border-ai bg-ai-soft px-3 py-2 text-[0.88rem] text-ai">Nejdřív potvrďte {pendingAi.length === 1 ? "AI návrh" : `${pendingAi.length} AI návrhy`}, jinak nejde finalizovat.</p>}
              <div className="mt-2 flex gap-2">
                <label className="sr-only" htmlFor="nis">Cílový NIS</label>
                <select id="nis" value={nis} onChange={(e) => setNis(e.target.value as "nis-a" | "nis-b")} className="h-11 flex-1 rounded-lg border border-line bg-white px-2 text-sm">
                  <option value="nis-a">NIS-A (HL7 v2)</option>
                  <option value="nis-b">NIS-B (FHIR)</option>
                </select>
                <button type="button" onClick={doSend} disabled={busy || !final} className="h-11 rounded-lg bg-primary px-4 text-sm font-semibold text-white hover:opacity-85 disabled:opacity-40">Odeslat</button>
              </div>
              {!final && <p className="text-xs text-muted">Odeslat jde až finalizovanou zprávu.</p>}
            </div>
          </Card>
          <Card title="Náhled zprávy" actions={<button type="button" onClick={() => setDoc(true)} aria-label="Otevřít náhled přes celou obrazovku" className="inline-flex size-9 items-center justify-center rounded-md text-primary hover:bg-primary-soft"><Maximize2 className="size-4" /></button>}>
            <button type="button" onClick={() => setDoc(true)} aria-label="Otevřít náhled zprávy přes celou obrazovku" data-testid="report-preview"
              className="block w-full cursor-zoom-in rounded-md text-left hover:ring-2 hover:ring-primary/40">
              <pre className="max-h-96 overflow-hidden whitespace-pre font-mono text-[11px] leading-relaxed">{mono}</pre>
            </button>
          </Card>
          <Card title="Původ údajů">
            <p className="text-sm text-muted">{report.provenance.sources.join(", ") || "údaj chybí"}{report.provenance.ai_model ? `. AI: ${report.provenance.ai_model}` : ""}</p>
          </Card>
        </aside>
      </div>

      {doc && (
        <div role="dialog" aria-modal="true" aria-labelledby="doc-title" data-testid="report-doc" className="fixed inset-0 z-50 flex flex-col bg-surface"
          onKeyDown={(e) => { if (e.key === "Escape") setDoc(false); }}>
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-white px-5 py-3">
            <div>
              <h2 id="doc-title" className="text-[1.1rem] font-semibold">{final ? "Náhled zprávy" : "Náhled a úpravy před podpisem"}</h2>
              <p className="text-[0.85rem] text-muted">{final ? "Zpráva je podepsaná, upravit ji už nelze." : "Text pište přímo do zprávy. Tabulky z vyšetření se neupravují."}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" onClick={copy} disabled={busy} className="h-10 rounded-lg border border-line px-3 text-sm font-semibold text-primary hover:bg-primary-soft">Kopírovat do AMIS</button>
              <button type="button" onClick={() => setDoc(false)} aria-label="Zavřít náhled" className="inline-flex size-10 items-center justify-center rounded-md hover:bg-surface"><X className="size-5" /></button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto px-3 py-6">
            <article className="mx-auto w-full max-w-[52rem] rounded-md border border-line bg-white px-6 py-8 shadow-sm sm:px-12 sm:py-12">
              <header className="mb-6 border-b border-line pb-4">
                <p className="text-[0.85rem] text-muted">Spánková ambulance · {patientId}</p>
                <h3 className="mt-1 text-[1.5rem] font-bold">{report.title}</h3>
              </header>
              {report.sections.map((sec) => {
                const aiPending = sec.ai && !accepted.has(sec.key);
                return (
                  <section key={sec.key} className={`group mb-5 rounded-md ${aiPending ? "border border-dashed border-ai bg-ai-soft p-3" : ""}`}>
                    <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                      <h4 className="text-[1.02rem] font-bold">{sec.title}{aiPending && <span className="ml-2 align-middle"><AiBadge /></span>}</h4>
                      {!final && (
                        <span className="flex items-center gap-1 opacity-100 sm:opacity-0 sm:group-focus-within:opacity-100 sm:group-hover:opacity-100">
                          {aiPending && <button type="button" onClick={() => setAccepted((a) => new Set(a).add(sec.key))} className="min-h-9 rounded-md bg-ai px-3 text-[0.85rem] font-semibold text-white">Potvrdit návrh</button>}
                          {sec.key !== "vysetreni" && !state.sim && !aiPending && (
                            <button type="button" onClick={() => doDraft(sec.key)} disabled={busy} className="inline-flex min-h-9 items-center gap-1 rounded-md px-2.5 text-[0.85rem] font-semibold text-ai hover:bg-ai-soft disabled:opacity-40">
                              <Sparkles aria-hidden="true" className="size-4" />Návrh AI
                            </button>
                          )}
                        </span>
                      )}
                    </div>
                    <AutoText label={sec.title} value={sec.text} readOnly={final} onChange={(v) => edit(sec.key, v)} />
                    {sec.key === "vysetreni" && report.tables.map((t) => (
                      <pre key={t.key} aria-label={t.title} className="mt-3 overflow-x-auto font-mono text-[11.5px] leading-relaxed">{monoTable(t)}</pre>
                    ))}
                  </section>
                );
              })}
              <footer className="mt-8 border-t border-line pt-4 text-[0.9rem] text-muted">
                {final ? `Podepsáno: ${me || "lékař"}` : "Podpis: po kliknutí na Podepsat a odeslat"}
              </footer>
            </article>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line bg-white px-5 py-3">
            <div className="text-[0.88rem]">
              {pendingAi.length > 0 && !final && <span className="text-ai">Nejdřív potvrďte {pendingAi.length === 1 ? "AI návrh" : `${pendingAi.length} AI návrhy`}.</span>}
              {blocking.length > 0 && !final && (
                <label className="ml-0 flex items-center gap-2 text-warn">
                  <input type="checkbox" checked={confirmIncomplete} onChange={(e) => setConfirmIncomplete(e.target.checked)} className="size-5" />
                  Beru na vědomí chybějící podklady ({blocking.length}).
                </label>
              )}
              {msg && !msg.ok && <span role="alert" className="text-bad">{msg.text}</span>}
            </div>
            <div className="flex items-center gap-2">
              <label className="sr-only" htmlFor="doc-nis">Cílový NIS</label>
              <select id="doc-nis" value={nis} onChange={(e) => setNis(e.target.value as "nis-a" | "nis-b")} className="h-11 rounded-lg border border-line bg-white px-2 text-sm">
                <option value="nis-a">NIS-A (HL7 v2)</option>
                <option value="nis-b">NIS-B (FHIR)</option>
              </select>
              {!final && <button type="button" onClick={doFinalize} disabled={busy || pendingAi.length > 0 || (blocking.length > 0 && !confirmIncomplete)} className="h-11 rounded-lg border border-primary px-4 text-sm font-semibold text-primary disabled:opacity-40">Jen podepsat</button>}
              <button type="button" onClick={doSignSend} data-testid="report-sign-send" disabled={busy || (!final && (pendingAi.length > 0 || (blocking.length > 0 && !confirmIncomplete)))}
                className="h-11 rounded-lg bg-primary px-5 text-sm font-semibold text-white hover:opacity-85 disabled:opacity-40">{final ? "Odeslat" : "Podepsat a odeslat"}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
