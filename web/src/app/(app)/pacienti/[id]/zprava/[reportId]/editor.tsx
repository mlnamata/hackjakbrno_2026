"use client";

// Editor zprávy (issue #37): sekce, AI návrh odlišený a potvrzovaný lékařem, kopírování do AMIS, odeslání do NIS.
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Card } from "@/components/ui";
import { composeMono, finalize, monoTable, getReport, saveSections, send, type Report } from "@/lib/reports";

export function ReportEditor({ patientId, reportId }: { patientId: string; reportId: string }) {
  const [state, setState] = useState<{ report: Report | null; sim: boolean } | null>(null);
  const [report, setReport] = useState<Report | null>(null);
  const [accepted, setAccepted] = useState<Set<string>>(new Set());
  const [nis, setNis] = useState<"nis-a" | "nis-b">("nis-a");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    getReport(reportId).then((s) => { setState(s); setReport(s.report); });
  }, [reportId]);

  const display = useMemo(() => `${patientId}`, [patientId]);
  const mono = useMemo(() => (report ? composeMono(report, display) : ""), [report, display]);
  if (!state) return <main className="p-9 text-[#4B6468]">Načítám zprávu…</main>;
  if (!report) {
    return (
      <main className="flex flex-col gap-3 p-9">
        <Link href={`/pacienti/${patientId}`} className="text-sm font-semibold text-[#0A5B63]">← {patientId}</Link>
        <p className="text-[#4B6468]">Zpráva nebyla nalezena (vzorová zpráva existuje jen pro S001).</p>
      </main>
    );
  }

  const final = report.status === "final";
  const pendingAi = report.sections.filter((s) => s.ai && !accepted.has(s.key));
  const edit = (key: string, text: string) =>
    setReport((r) => r && { ...r, sections: r.sections.map((s) => (s.key === key ? { ...s, text, edited: true } : s)) });

  async function run(fn: () => Promise<string>) {
    setBusy(true); setMsg(null);
    try { setMsg({ ok: true, text: await fn() }); } catch { setMsg({ ok: false, text: "Akce se nepodařila, zkuste to znovu." }); }
    setBusy(false);
  }

  const copy = () => run(async () => {
    await navigator.clipboard.writeText(mono);
    return "Zkopírováno. Vložte do AMIS v neproporcionálním písmu.";
  });
  const doFinalize = () => run(async () => {
    if (!report || !state) return "";
    await saveSections(report, state.sim);
    await finalize(report, "MUDr. Nováková (demo)", state.sim);
    setReport({ ...report, status: "final" });
    return "Zpráva finalizována, upravit ji už nelze.";
  });
  const doSend = () => run(async () => {
    if (!report || !state) return "";
    const d = await send(report, nis, state.sim);
    return `Odesláno do ${d.nis}: ${d.status}${state.sim ? " (simulace)" : ""}.`;
  });

  return (
    <main className="flex flex-col gap-5 p-5 md:p-9">
      <div>
        <Link href={`/pacienti/${patientId}`} className="text-sm font-semibold text-[#0A5B63] hover:underline">← {patientId}</Link>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-[28px] font-bold tracking-tight">{report.title}</h1>
          <span className={`rounded-full px-3 py-1 text-xs font-bold ${final ? "bg-[#E4F3EA] text-[#1B6B3A]" : "bg-[#FFF3DC] text-[#7A4700]"}`}>{final ? "FINÁLNÍ" : "KONCEPT"}</span>
        </div>
        <p className="mt-1 text-sm text-[#4B6468]">{patientId} · šablona {report.template}{state.sim && " · vzorová zpráva"}</p>
      </div>

      {report.warnings.map((w, i) => (
        <p key={i} role="alert" className="rounded-xl border border-[#EBCB8B] bg-[#FFF3DC] px-4 py-3 text-[15px] text-[#6B3F00]">{w.text}</p>
      ))}
      {msg && <p role={msg.ok ? "status" : "alert"} className={`rounded-xl px-4 py-3 text-[15px] font-medium ${msg.ok ? "bg-[#E4F3EA] text-[#1B6B3A]" : "bg-[#FDECEA] text-[#9B1C12]"}`}>{msg.text}</p>}

      <div className="flex flex-wrap items-start gap-5">
        <div className="flex min-w-0 flex-[999_1_460px] flex-col gap-4">
          {report.sections.map((s) => {
            const aiPending = s.ai && !accepted.has(s.key);
            return (
              <Card key={s.key} className={aiPending ? "!border-[#B9A8F5] !bg-[#F6F3FF]" : ""}>
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <label htmlFor={`sec-${s.key}`} className="text-[17px] font-bold">{s.title}</label>
                  {s.ai && (
                    <span className="flex items-center gap-2">
                      <span className="rounded-full bg-[#EDE9FE] px-2.5 py-0.5 text-xs font-bold text-[#4C2FB8]">{aiPending ? "AI návrh, čeká na potvrzení" : "AI návrh potvrzen lékařem"}</span>
                      {aiPending && !final && (
                        <button type="button" onClick={() => setAccepted((a) => new Set(a).add(s.key))} className="h-9 rounded-lg bg-[#4C2FB8] px-3 text-sm font-semibold text-white hover:bg-[#3B2490]">Potvrdit</button>
                      )}
                    </span>
                  )}
                </div>
                <textarea
                  id={`sec-${s.key}`} value={s.text} readOnly={final} onChange={(e) => edit(s.key, e.target.value)} rows={Math.max(3, Math.ceil(s.text.length / 90) + 1)}
                  className="w-full resize-y rounded-lg border border-[#D3E0E1] bg-white p-3 text-[15px] leading-relaxed read-only:bg-[#F7FAFA]"
                />
                {s.key === "vysetreni" && report.tables.length > 0 && (
                  <div className="mt-3 flex flex-col gap-3">
                    {report.tables.map((t) => (
                      <pre key={t.key} className="overflow-x-auto rounded-lg bg-[#F7FAFA] p-3 font-mono text-xs leading-relaxed">{monoTable(t)}</pre>
                    ))}
                  </div>
                )}
              </Card>
            );
          })}
        </div>

        <aside className="sticky top-4 flex min-w-0 flex-1 basis-72 flex-col gap-4">
          <Card title="Akce">
            <div className="flex flex-col gap-2.5">
              <button type="button" onClick={copy} disabled={busy} className="h-11 rounded-xl border border-[#0B3A40] text-sm font-semibold text-[#0B3A40] hover:bg-[#F2F6F6] disabled:opacity-50">Kopírovat do AMIS (text)</button>
              <button type="button" onClick={doFinalize} disabled={busy || final || pendingAi.length > 0} className="h-11 rounded-xl bg-[#0E7C86] text-sm font-semibold text-white hover:bg-[#0A5B63] disabled:opacity-40">Finalizovat a podepsat</button>
              {pendingAi.length > 0 && !final && <p className="text-xs text-[#4C2FB8]">Nejdřív potvrďte {pendingAi.length}× AI návrh, jinak nejde finalizovat.</p>}
              <div className="mt-2 flex gap-2">
                <label className="sr-only" htmlFor="nis">Cílový NIS</label>
                <select id="nis" value={nis} onChange={(e) => setNis(e.target.value as "nis-a" | "nis-b")} className="h-11 flex-1 rounded-xl border border-[#D3E0E1] bg-white px-2 text-sm">
                  <option value="nis-a">NIS-A (HL7 v2)</option>
                  <option value="nis-b">NIS-B (FHIR)</option>
                </select>
                <button type="button" onClick={doSend} disabled={busy || !final} className="h-11 rounded-xl bg-[#0B3A40] px-4 text-sm font-semibold text-white hover:bg-[#14565E] disabled:opacity-40">Odeslat</button>
              </div>
              {!final && <p className="text-xs text-[#4B6468]">Odeslat jde až finalizovanou zprávu.</p>}
            </div>
          </Card>
          <Card title="Náhled pro AMIS">
            <pre tabIndex={0} aria-label="Náhled textu pro AMIS" className="max-h-96 overflow-auto whitespace-pre font-mono text-[11px] leading-relaxed">{mono}</pre>
          </Card>
          <Card title="Původ údajů">
            <p className="text-sm text-[#4B6468]">{report.provenance.sources.join(", ") || "údaj chybí"}{report.provenance.ai_model ? ` · AI: ${report.provenance.ai_model}` : ""}</p>
          </Card>
        </aside>
      </div>
    </main>
  );
}
