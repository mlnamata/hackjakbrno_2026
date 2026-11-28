"use client";

// Editor zprávy (issue #37): sekce, AI návrh odlišený a potvrzovaný lékařem, kopírování do AMIS, odeslání do NIS.
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Sparkles } from "lucide-react";
import { AiBadge, Card } from "@/components/ui";
import { aiDraft, composeMono, finalize, monoTable, getReport, saveSections, send, type Report } from "@/lib/reports";

export function ReportEditor({ reportId }: { reportId: string }) {
  const [state, setState] = useState<{ report: Report | null; sim: boolean } | null>(null);
  const [report, setReport] = useState<Report | null>(null);
  const [accepted, setAccepted] = useState<Set<string>>(new Set());
  const [nis, setNis] = useState<"nis-a" | "nis-b">("nis-a");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmIncomplete, setConfirmIncomplete] = useState(false);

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
    await finalize(report, "MUDr. Nováková (demo)", state.sim, confirmIncomplete);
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
  const doSend = () => run(async () => {
    if (!report || !state) return "";
    const d = await send(report, nis, state.sim);
    return `Odesláno do ${d.nis}: ${d.status}${state.sim ? " (simulace)" : ""}.`;
  });

  return (
    <div className="flex flex-col gap-5">
      <div>
        <Link href={`/pacienti/${patientId}`} className="inline-flex min-h-11 items-center text-sm font-semibold text-primary hover:underline">← {patientId}</Link>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-[1.85rem] font-bold">{report.title}</h1>
          <span className={`rounded-full px-3 py-1 text-[0.85rem] font-semibold ${final ? "bg-ok-soft text-ok" : "bg-warn-soft text-warn"}`}>{final ? "Finální, podepsaná" : "Koncept"}</span>
        </div>
        <p className="mt-1 text-sm text-muted">{patientId} · šablona {report.template}{state.sim && " · vzorová zpráva"}</p>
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
              <button type="button" onClick={doFinalize} disabled={busy || final || pendingAi.length > 0 || (blocking.length > 0 && !confirmIncomplete)} className="h-11 rounded-lg bg-primary text-sm font-semibold text-white hover:opacity-85 disabled:opacity-40">Finalizovat a podepsat</button>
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
          <Card title="Náhled pro AMIS">
            <pre tabIndex={0} aria-label="Náhled textu pro AMIS" className="max-h-96 overflow-auto whitespace-pre font-mono text-[11px] leading-relaxed">{mono}</pre>
          </Card>
          <Card title="Původ údajů">
            <p className="text-sm text-muted">{report.provenance.sources.join(", ") || "údaj chybí"}{report.provenance.ai_model ? `. AI: ${report.provenance.ai_model}` : ""}</p>
          </Card>
        </aside>
      </div>
    </div>
  );
}
