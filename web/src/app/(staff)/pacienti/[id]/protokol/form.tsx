"use client";

// Digitální noční protokol spánkového technika (issue #51), pole 1:1 podle papírového protokolu FN Brno (str. 14–15):
// hlavička měření, zapojil/uložil/odpojil, noční list po 45 minutách, maska a ventilace, důležité informace, závěr.
// Pacient je jen pseudonym. Údaje, které technik nevyplní, jsou ve zprávě „údaj chybí“, nic se nedomýšlí.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Button, Card, ErrorBox } from "@/components/ui";
import { ApiError, postJson } from "@/lib/api";

type Row = { time: string; stage: string; spo2_max: string; spo2_min: string; position: string; note: string; snoring: boolean };
type Step = { by: string; time: string; comment: string };

const STAGES = ["W", "1", "2", "3", "R"];
const POSITIONS = ["BK", "R", "L", "PR"];
const EXAMS: [string, string][] = [["diagnostika", "Diagnostika"], ["titrace", "Titrace"], ["autonomni", "Autonomní testování"], ["vyzkum", "Výzkum"], ["jine", "Jiné"]];

/** Intervaly po 45 minutách od času zhasnutí (21:00 → 21:45, 22:30, …, 06:45), jako řádky papírového listu. */
function makeRows(lightsOut: string): Row[] {
  const [h, m] = lightsOut.split(":").map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return [];
  return Array.from({ length: 13 }, (_, i) => {
    const t = (h * 60 + m + 45 * (i + 1)) % 1440;
    return { time: `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`, stage: "", spo2_max: "", spo2_min: "", position: "", note: "", snoring: false };
  });
}

const num = (s: string) => (s.trim() === "" ? null : Number(s.replace(",", ".")));
const int = (s: string) => (s.trim() === "" ? null : Math.round(Number(s)));

const field = "min-h-11 w-full rounded-lg border border-line bg-white px-3 text-base";
const lab = "flex flex-col gap-1 text-sm font-medium";

export function ProtocolForm({ patientId }: { patientId: string }) {
  const router = useRouter();
  const today = new Date().toISOString().slice(0, 10);
  const [f, setF] = useState({
    measured_on: today, exam: "titrace", exam_other: "", height_cm: "", weight_kg: "", neck_cm: "", waist_cm: "", hip_cm: "", thigh_cm: "",
    bed: "", device: "Nox", doctor: "", pillows: "", head_raised: "", bp: "", pulse: "", temp_c: "", ess: "", av_consent: false, lights_out: "21:00",
    eeg: "", ecg: "", mask_type: "", mask_model: "", mask_size: "", notes: "", conclusion: "", patient_signed: false, nurse_signed_by: "",
  });
  const [steps, setSteps] = useState<Record<"connected" | "saved" | "disconnected", Step>>({
    connected: { by: "", time: "", comment: "" }, saved: { by: "", time: "", comment: "" }, disconnected: { by: "", time: "", comment: "" },
  });
  const [vent, setVent] = useState({ mode: "", cpap_pressure: "", epr: "", ipap: "", epap: "", asv_epap: "", min_ps: "", max_ps: "" });
  const [rows, setRows] = useState<Row[]>(() => makeRows("21:00"));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ id: string; missing: string[]; stored: string } | null>(null);

  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((s) => ({ ...s, [k]: v }));
  const setRow = (i: number, patch: Partial<Row>) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const filled = useMemo(() => rows.filter((r) => r.stage || r.position || r.spo2_min || r.note).length, [rows]);

  async function save() {
    setBusy(true); setError(null);
    const step = (s: Step) => ({ by: s.by || null, time: s.time || null, comment: s.comment || null });
    const body = {
      measured_on: f.measured_on, exam: f.exam, exam_other: f.exam_other || null,
      height_cm: num(f.height_cm), weight_kg: num(f.weight_kg), neck_cm: num(f.neck_cm), waist_cm: num(f.waist_cm), hip_cm: num(f.hip_cm), thigh_cm: num(f.thigh_cm),
      bed: int(f.bed), device: f.device || "Nox", doctor: f.doctor || null, pillows: int(f.pillows), head_raised: f.head_raised === "" ? null : f.head_raised === "ano",
      bp: f.bp || null, pulse: int(f.pulse), temp_c: num(f.temp_c), ess: int(f.ess), av_consent: f.av_consent, lights_out: f.lights_out || null,
      connected: step(steps.connected), saved: step(steps.saved), disconnected: step(steps.disconnected),
      rows: rows.filter((r) => r.stage || r.position || r.spo2_min || r.spo2_max || r.note || r.snoring).map((r) => ({
        time: r.time, stage: r.stage || null, spo2_max: int(r.spo2_max), spo2_min: int(r.spo2_min), position: r.position || null, note: r.note || null, snoring: r.snoring || null,
      })),
      eeg: f.eeg || null, ecg: f.ecg || null, mask_type: f.mask_type || null, mask_model: f.mask_model || null, mask_size: f.mask_size || null,
      ventilation: {
        mode: vent.mode || null, cpap_pressure: num(vent.cpap_pressure), epr: num(vent.epr), ipap: num(vent.ipap), epap: num(vent.epap),
        asv_epap: num(vent.asv_epap), min_ps: num(vent.min_ps), max_ps: num(vent.max_ps),
      },
      notes: f.notes || null, conclusion: f.conclusion || null, patient_signed: f.patient_signed, nurse_signed_by: f.nurse_signed_by || null,
    };
    try {
      setDone(await postJson<{ id: string; missing: string[]; stored: string }>(`/patients/${patientId}/psg-protocol`, body));
    } catch (e) {
      setError(e instanceof ApiError && e.status === 422 ? "Některá hodnota je mimo povolený rozsah nebo ve špatném tvaru (např. TK zapište jako 120/80)." : "Uložení se nepodařilo. Zkuste to znovu.");
    }
    setBusy(false);
  }

  if (done) return (
    <div className="space-y-5">
      <Card title="Protokol uložen">
        <p role="status">Noční protokol {done.id} je uložen{done.stored === "outbox" ? " (zápis do FHIR čeká na spojení)" : " ve FHIR"}. Zobrazí se ve zprávě z titrace PSG.</p>
        {done.missing.length > 0 && (
          <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-amber-900">Nevyplněno (ve zprávě bude „údaj chybí“): {done.missing.join(", ")}.</p>
        )}
        <div className="mt-4 flex flex-wrap gap-3">
          <Button onClick={() => router.push(`/pacienti/${patientId}`)}>Zpět na pacienta</Button>
          <Button variant="secondary" onClick={() => setDone(null)}>Upravit a uložit znovu</Button>
        </div>
      </Card>
    </div>
  );

  return (
    <div className="space-y-5">
      <div>
        <Link href={`/pacienti/${patientId}`} className="inline-flex min-h-11 items-center text-sm text-muted hover:underline">← {patientId}</Link>
        <h1 className="text-[1.85rem] font-bold">Protokol o polysomnografickém vyšetření</h1>
        <p className="text-muted">Pacient {patientId}. Pole podle papírového protokolu FN Brno. Co nevyplníte, bude ve zprávě „údaj chybí“.</p>
      </div>
      <ErrorBox error={error} />

      <Card title="Měření">
        <div className="grid grid-cols-[repeat(auto-fit,minmax(160px,1fr))] gap-3">
          <label className={lab}>Datum měření<input type="date" className={field} value={f.measured_on} onChange={(e) => set("measured_on", e.target.value)} /></label>
          <label className={lab}>Postel č.<select className={field} value={f.bed} onChange={(e) => set("bed", e.target.value)}><option value="">–</option>{[1, 2, 3, 4, 5].map((n) => <option key={n}>{n}</option>)}</select></label>
          <label className={lab}>Přístroj<input className={field} value={f.device} onChange={(e) => set("device", e.target.value)} /></label>
          <label className={lab}>Lékař<input className={field} value={f.doctor} onChange={(e) => set("doctor", e.target.value)} /></label>
          <label className={lab}>Polštářů<select className={field} value={f.pillows} onChange={(e) => set("pillows", e.target.value)}><option value="">–</option><option>1</option><option>2</option></select></label>
          <label className={lab}>Zvednutí pod hlavou<select className={field} value={f.head_raised} onChange={(e) => set("head_raised", e.target.value)}><option value="">–</option><option value="ano">Ano</option><option value="ne">Ne</option></select></label>
        </div>
        <fieldset className="mt-4"><legend className="mb-1 text-sm font-medium">Název vyšetření</legend>
          <div className="flex flex-wrap gap-2">
            {EXAMS.map(([v, l]) => (
              <button key={v} type="button" aria-pressed={f.exam === v} onClick={() => set("exam", v)}
                className={`min-h-11 rounded-lg border px-4 text-[0.95rem] ${f.exam === v ? "border-primary bg-primary text-white" : "border-line bg-white"}`}>{l}</button>
            ))}
          </div>
          {f.exam === "jine" && <input aria-label="Jiné vyšetření" className={`${field} mt-2 max-w-sm`} placeholder="Jiné" value={f.exam_other} onChange={(e) => set("exam_other", e.target.value)} />}
        </fieldset>
      </Card>

      <Card title="Tělesné míry a vitální funkce">
        <div className="grid grid-cols-[repeat(auto-fit,minmax(130px,1fr))] gap-3">
          {([["height_cm", "Výška (cm)"], ["weight_kg", "Hmotnost (kg)"], ["neck_cm", "Obvod krku (cm)"], ["waist_cm", "Obvod pasu (cm)"], ["hip_cm", "Obvod boků (cm)"], ["thigh_cm", "Obvod stehna (cm)"],
            ["bp", "TK (např. 120/80)"], ["pulse", "P (tep/min)"], ["temp_c", "TT (°C)"], ["ess", "ESS (0 až 24)"]] as const).map(([k, l]) => (
            <label key={k} className={lab}>{l}<input inputMode="decimal" className={field} value={f[k]} onChange={(e) => set(k, e.target.value)} /></label>
          ))}
        </div>
      </Card>

      <Card title="Zapojení a odpojení">
        <div className="grid gap-4 md:grid-cols-3">
          {([["connected", "Zapojil(a)"], ["saved", "Uložil(a)"], ["disconnected", "Odpojil(a)"]] as const).map(([k, l]) => (
            <fieldset key={k} className="flex flex-col gap-2"><legend className="mb-1 font-semibold">{l}</legend>
              <input aria-label={`${l}: jméno`} placeholder="Jméno" className={field} value={steps[k].by} onChange={(e) => setSteps((s) => ({ ...s, [k]: { ...s[k], by: e.target.value } }))} />
              <input aria-label={`${l}: čas`} type="time" className={field} value={steps[k].time} onChange={(e) => setSteps((s) => ({ ...s, [k]: { ...s[k], time: e.target.value } }))} />
              <input aria-label={`${l}: komentář`} placeholder="Komentář" className={field} value={steps[k].comment} onChange={(e) => setSteps((s) => ({ ...s, [k]: { ...s[k], comment: e.target.value } }))} />
            </fieldset>
          ))}
        </div>
      </Card>

      <Card title={`Noční list po 45 minutách (vyplněno ${filled})`}>
        <label className={`${lab} mb-3 max-w-[200px]`}>Čas zhasnutí
          <input type="time" className={field} value={f.lights_out} onChange={(e) => { set("lights_out", e.target.value); if (!filled) setRows(makeRows(e.target.value)); }} />
        </label>
        <div tabIndex={0} role="region" aria-label="Noční list" className="overflow-x-auto">
          <table className="w-full min-w-[820px] text-sm">
            <thead><tr className="text-left text-muted"><th className="p-2 font-medium">Čas</th><th className="p-2 font-medium">Stage</th><th className="p-2 font-medium">SpO2 max</th><th className="p-2 font-medium">SpO2 min</th><th className="p-2 font-medium">Pozice těla</th><th className="p-2 font-medium">Chrápání</th><th className="p-2 font-medium">Vstupy, abnormality, události, tech. problémy</th></tr></thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={r.time + i} className="border-t border-line align-top">
                  <th scope="row" className="p-2 text-left font-semibold tabular-nums">{r.time}</th>
                  <td className="p-2"><div className="flex gap-1" role="group" aria-label={`Stage ${r.time}`}>{STAGES.map((s) => <button key={s} type="button" aria-pressed={r.stage === s} onClick={() => setRow(i, { stage: r.stage === s ? "" : s })} className={`size-11 rounded-lg border font-semibold ${r.stage === s ? "border-primary bg-primary text-white" : "border-line bg-white"}`}>{s}</button>)}</div></td>
                  <td className="p-2"><input aria-label={`SpO2 max ${r.time}`} inputMode="numeric" className={`${field} w-20`} value={r.spo2_max} onChange={(e) => setRow(i, { spo2_max: e.target.value })} /></td>
                  <td className="p-2"><input aria-label={`SpO2 min ${r.time}`} inputMode="numeric" className={`${field} w-20`} value={r.spo2_min} onChange={(e) => setRow(i, { spo2_min: e.target.value })} /></td>
                  <td className="p-2"><div className="flex gap-1" role="group" aria-label={`Pozice ${r.time}`}>{POSITIONS.map((s) => <button key={s} type="button" aria-pressed={r.position === s} onClick={() => setRow(i, { position: r.position === s ? "" : s })} className={`min-h-11 min-w-11 rounded-lg border px-2 font-semibold ${r.position === s ? "border-primary bg-primary text-white" : "border-line bg-white"}`}>{s}</button>)}</div></td>
                  <td className="p-2"><label className="flex min-h-11 items-center gap-2"><input type="checkbox" className="size-5" checked={r.snoring} onChange={(e) => setRow(i, { snoring: e.target.checked })} /><span className="sr-only">Chrápání {r.time}</span>Ano</label></td>
                  <td className="p-2"><input aria-label={`Poznámka ${r.time}`} className={field} value={r.note} onChange={(e) => setRow(i, { note: e.target.value })} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="mt-3 grid gap-3 md:grid-cols-2">
          <label className={lab}>EEG<input className={field} value={f.eeg} onChange={(e) => set("eeg", e.target.value)} /></label>
          <label className={lab}>ECG<input className={field} value={f.ecg} onChange={(e) => set("ecg", e.target.value)} /></label>
        </div>
      </Card>

      <Card title="Maska a ventilace">
        <fieldset className="mb-3"><legend className="mb-1 text-sm font-medium">Typ masky</legend>
          <div className="flex flex-wrap gap-2">
            {[["FF", "FF"], ["nasal", "Nasal"], ["jina", "Jiná"]].map(([v, l]) => (
              <button key={v} type="button" aria-pressed={f.mask_type === v} onClick={() => set("mask_type", f.mask_type === v ? "" : v)}
                className={`min-h-11 rounded-lg border px-4 ${f.mask_type === v ? "border-primary bg-primary text-white" : "border-line bg-white"}`}>{l}</button>
            ))}
          </div>
        </fieldset>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(160px,1fr))] gap-3">
          <label className={lab}>Model<input className={field} value={f.mask_model} onChange={(e) => set("mask_model", e.target.value)} /></label>
          <label className={lab}>Velikost<input className={field} value={f.mask_size} onChange={(e) => set("mask_size", e.target.value)} /></label>
        </div>
        <fieldset className="mt-4"><legend className="mb-1 text-sm font-medium">Typ ventilace</legend>
          <div className="flex flex-wrap gap-2">
            {["CPAP", "BiPAP", "ASV"].map((m) => (
              <button key={m} type="button" aria-pressed={vent.mode === m} onClick={() => setVent((v) => ({ ...v, mode: v.mode === m ? "" : m }))}
                className={`min-h-11 rounded-lg border px-4 ${vent.mode === m ? "border-primary bg-primary text-white" : "border-line bg-white"}`}>{m}</button>
            ))}
          </div>
          <div className="mt-3 grid grid-cols-[repeat(auto-fit,minmax(130px,1fr))] gap-3">
            {vent.mode === "CPAP" && (<><label className={lab}>Tlak (cm H2O)<input inputMode="decimal" className={field} value={vent.cpap_pressure} onChange={(e) => setVent((v) => ({ ...v, cpap_pressure: e.target.value }))} /></label><label className={lab}>EPR<input inputMode="decimal" className={field} value={vent.epr} onChange={(e) => setVent((v) => ({ ...v, epr: e.target.value }))} /></label></>)}
            {vent.mode === "BiPAP" && (<><label className={lab}>IPAP (cm H2O)<input inputMode="decimal" className={field} value={vent.ipap} onChange={(e) => setVent((v) => ({ ...v, ipap: e.target.value }))} /></label><label className={lab}>EPAP (cm H2O)<input inputMode="decimal" className={field} value={vent.epap} onChange={(e) => setVent((v) => ({ ...v, epap: e.target.value }))} /></label></>)}
            {vent.mode === "ASV" && (<><label className={lab}>EPAP (cm H2O)<input inputMode="decimal" className={field} value={vent.asv_epap} onChange={(e) => setVent((v) => ({ ...v, asv_epap: e.target.value }))} /></label><label className={lab}>minPS<input inputMode="decimal" className={field} value={vent.min_ps} onChange={(e) => setVent((v) => ({ ...v, min_ps: e.target.value }))} /></label><label className={lab}>maxPS<input inputMode="decimal" className={field} value={vent.max_ps} onChange={(e) => setVent((v) => ({ ...v, max_ps: e.target.value }))} /></label></>)}
          </div>
        </fieldset>
      </Card>

      <Card title="Důležité informace, závěr a podpisy">
        <label className={lab}>Důležité informace o průběhu měření a o pacientovi<textarea rows={4} maxLength={2000} className={`${field} py-2`} value={f.notes} onChange={(e) => set("notes", e.target.value)} /></label>
        <label className={`${lab} mt-3`}>Závěr<textarea rows={3} maxLength={1000} className={`${field} py-2`} value={f.conclusion} onChange={(e) => set("conclusion", e.target.value)} /></label>
        <div className="mt-4 space-y-3">
          <label className="flex items-start gap-3 rounded-lg border border-line bg-surface p-3"><input type="checkbox" className="mt-0.5 size-6" checked={f.av_consent} onChange={(e) => set("av_consent", e.target.checked)} />
            <span>Pacient je informován a souhlasí, že během vyšetření PSG/PG/Titrace je pořizován audio i video záznam.</span></label>
          <label className="flex min-h-11 items-center gap-3"><input type="checkbox" className="size-6" checked={f.patient_signed} onChange={(e) => set("patient_signed", e.target.checked)} />Pacient podepsal (papírově nebo na tabletu)</label>
          <label className={`${lab} max-w-sm`}>Podpis sestry (jméno)<input className={field} value={f.nurse_signed_by} onChange={(e) => set("nurse_signed_by", e.target.value)} /></label>
        </div>
      </Card>

      <div className="sticky bottom-0 -mx-4 flex flex-wrap items-center justify-end gap-3 border-t border-line bg-surface/95 px-4 py-3 backdrop-blur">
        <span className="mr-auto text-sm text-muted">Protokol se uloží do záznamu pacienta a objeví se ve zprávě z titrace PSG.</span>
        <Button disabled={busy} onClick={save}>{busy ? "Ukládám…" : "Uložit protokol"}</Button>
      </div>
    </div>
  );
}
