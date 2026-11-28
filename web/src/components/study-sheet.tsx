// Výsledkový list vyšetření ve formě FN Brno (#93): „Zpráva z polygrafického vyšetření“ (PG, na výšku)
// a „Zpráva z polysomnografie“ (PSG, na šířku). Data jsou z FHIR (DiagnosticReport + Observation, u importu
// z exportu přístroje celý export `sheet`). Prázdné pole = údaj ve zdroji chybí, nic se nedopočítává.
import type { ReactNode } from "react";

/* eslint-disable @typescript-eslint/no-explicit-any -- export přístroje má volnou strukturu podle výrobce */
type Sheet = Record<string, any>;
export type Study = {
  id: string; kind: string; title: string; date: string; conclusion: string | null; fhir: string;
  values: Record<string, number | null>; tables: { key: string; title: string; columns: string[]; rows: (string | number | null)[][] }[];
  sheet: Sheet | null;
  patient: { id: string; display: string; name: string | null; rc: string | null; birth_date: string | null; age: number | null; sex: string | null;
    height_cm?: number | null; weight_kg?: number | null; bmi?: number | null; neck_cm?: number | null; ess_last?: number | null };
};

const n = (v: unknown, digits = 1) => (v === null || v === undefined || v === "" ? "" : typeof v === "number" ? v.toLocaleString("cs-CZ", { maximumFractionDigits: digits }) : String(v));
const czDate = (iso?: string | null) => { if (!iso) return ""; const [y, m, d] = iso.slice(0, 10).split("-"); return `${Number(d)}. ${Number(m)}. ${y}`; };
const sexCs = (s?: string | null) => (s === "female" ? "žena" : s === "male" ? "muž" : "");
const split = (name?: string | null) => { const p = (name ?? "").trim().split(/\s+/); return { given: p.slice(0, -1).join(" ") || p[0] || "", family: p.length > 1 ? p[p.length - 1] : "" }; };
const hm = (min?: number | null) => (min == null ? "" : `${Math.floor(min / 60)}h ${Math.round(min % 60)}m`);
const tableRows = (s: Study, key: string) => s.tables.find((t) => t.key === key)?.rows ?? [];

/** Hlavička nemocnice jako na formulářích FN Brno (text, ne logo). */
function Letterhead({ right }: { right?: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-6 border-b-2 border-black pb-2">
      <div className="flex items-start gap-3">
        <span aria-hidden="true" className="mt-0.5 h-9 w-2.5 bg-black" />
        <p className="text-[15px] font-black uppercase leading-[1.05] tracking-tight">Fakultní<br />nemocnice<br />Brno</p>
        <p className="ml-3 text-[9px] leading-tight">FAKULTNÍ NEMOCNICE BRNO<br />Jihlavská 20, 625 00 Brno<br />IČO 652 69 705<br />PRACOVIŠTĚ NEMOCNICE BOHUNICE A PORODNICE</p>
        <p className="ml-3 text-[9px] leading-tight">VŠEOBECNÁ INTERNÍ KLINIKA<br />Sekretariát: Tel.: 532 233 262</p>
      </div>
      {right}
    </div>
  );
}

const cell = "border border-black px-1.5 py-0.5 text-right tabular-nums";
const head = "border border-black px-1.5 py-0.5 text-center font-semibold";
const lab = "px-1.5 py-0.5 text-left";

/* ---------------- PG ---------------- */
export function PgSheet({ s }: { s: Study }) {
  const sh = s.sheet ?? {};
  const v = s.values;
  const p = s.patient; const nm = split(p.name);
  const sum = sh.summary ?? {};
  const ox = sh.oximetry_pulse ?? {};
  const ev = sh.respiratory_events ?? {};
  const evRows: any[] = ev.radky ?? tableRows(s, "respiracni_udalosti").map((r) => ({ udalost: r[0], index_celkem_h: r[1], index_na_zadech_h: r[2], index_na_boku_h: r[3], pocet: r[4] }));
  const spo2Tab = Object.fromEntries(tableRows(s, "spo2").map((r) => [String(r[0]), r[1]]));
  const ahi = sum.ahi ?? v.ahi, odi = sum.odi ?? ox.odi_h ?? v.odi, si = sum.si_pct ?? v.si_pct;
  const spMean = ox.spo2_prumer_pct ?? v.spo2_mean_pct ?? spo2Tab["SpO2 průměr %"], spMin = ox.spo2_min_pct ?? v.spo2_min_pct ?? spo2Tab["SpO2 min %"];
  const t90 = ox.spo2_pod_90_pct ?? v.t90_pct ?? spo2Tab["SpO2 < 90 % (% času)"];
  const indent = (u: string) => /Obstruk|Smíšen|Centrál/.test(u);
  const oa = evRows.find((r) => /Obstruk/.test(r.udalost))?.index_celkem_h, hy = evRows.find((r) => /^Hypopnoe/.test(r.udalost))?.index_celkem_h;
  const ma = evRows.find((r) => /Smíšen/.test(r.udalost))?.index_celkem_h, ca = evRows.find((r) => /Centrál/.test(r.udalost))?.index_celkem_h;
  return (
    <article data-testid="study-sheet-pg" className="sheet-a4 mx-auto bg-white p-8 text-[11px] leading-snug text-black shadow-[var(--shadow-card)] print:shadow-none">
      <Letterhead />
      <h2 className="my-4 text-center text-[20px] font-bold">Zpráva z polygrafického vyšetření</h2>
      <section className="grid grid-cols-2 gap-x-10">
        <div>
          <h3 className="mb-1 text-[14px] font-bold">Pacient</h3>
          <Kv k="Jméno:" v={nm.given} bold /><Kv k="Příjmení:" v={nm.family} bold /><Kv k="Rodné číslo:" v={p.rc} />
        </div>
        <div className="pt-6"><Kv k="Výška:" v={n(sh.anthropometry?.vyska_cm ?? p.height_cm)} /><Kv k="Váha:" v={n(sh.anthropometry?.vaha_kg ?? p.weight_kg)} /><Kv k="BMI:" v={n(sh.anthropometry?.bmi ?? p.bmi)} /></div>
      </section>
      <h3 className="mb-1 mt-3 text-[14px] font-bold">Informace o vyšetření</h3>
      <section className="grid grid-cols-2 gap-x-10">
        <div><Kv k="Datum vyšetření:" v={czDate(s.date)} /><Kv k="Doba měření:" v={sh.recording?.analysis_time} /><Kv k="Typ přístroje:" v={sh.device} /><Kv k="Výrobní číslo přístroje:" v={sh.recording?.serial ?? "N/A"} /></div>
        <div><Kv k="Začátek analýzy:" v={sh.recording?.start} /><Kv k="Konec analýzy:" v={sh.recording?.end} /><Kv k="Doba analýzy:" v={sh.recording?.analysis_time} /><Kv k="Kvalita záznamu:" v={sh.recording?.signal_quality_pct != null ? `${n(sh.recording.signal_quality_pct)} %` : ""} /></div>
      </section>
      <h3 className="mb-1 mt-3 text-[14px] font-bold">Přehled</h3>
      <p className="flex flex-wrap justify-between gap-4 text-[14px] font-bold">
        <span>AHI: <span className="ml-4">{n(ahi)} /h</span></span><span>ODI: <span className="ml-4">{n(odi)} /h</span></span><span>SI <span className="text-[11px] font-normal">(index chrápání)</span>: {n(si)} %</span>
      </p>
      <table className="mt-3 w-full border-collapse">
        <thead>
          <tr className="border-b border-black"><th className="text-left text-[12px]">Přehled respiračních událostí:</th><th className="text-right">Celkem</th><th className="text-right">Na zádech</th><th className="text-right">Na boku</th><th className="text-right">Počet</th></tr>
        </thead>
        <tbody>
          {evRows.map((r) => (
            <tr key={r.udalost}><td className={`${lab} ${indent(r.udalost) ? "pl-6" : ""}`}>{r.udalost}:</td><td className="text-right tabular-nums">{n(r.index_celkem_h)} /h</td><td className="text-right">{n(r.index_na_zadech_h)} /h</td><td className="text-right">{n(r.index_na_boku_h)} /h</td><td className="text-right tabular-nums">{n(r.pocet)}</td></tr>
          ))}
          {ev.dechova_frekvence_min != null && <tr><td className={lab}>Dechová frekvence (dechů/min):</td><td className="text-right">{n(ev.dechova_frekvence_min)} /m</td><td className="text-right">/m</td><td className="text-right">/m</td><td /></tr>}
          <tr className="border-b border-black"><td /><td colSpan={3} className="pt-2 text-center text-[10px] font-semibold">Procentuální přehled:</td><td className="pt-2 text-right text-[10px] font-semibold">Trvání</td></tr>
          <tr><td className={lab}>Chrápání:</td><td className="text-right">{n(ev.chrapani_pct ?? si)} %</td><td className="text-right">%</td><td className="text-right">%</td><td className="text-right">{n(ev.chrapani_trvani_min)} m</td></tr>
          <tr><td className={lab}>Omezení průtoku:</td><td className="text-right">{n(ev.omezeni_prutoku_pct)} %</td><td className="text-right">%</td><td className="text-right">%</td><td /></tr>
          <tr><td className={lab}>Cheyne-Stokesovo dýchání:</td><td className="text-right">{n(ev.cheyne_stokes_pct)} %</td><td className="text-right">%</td><td className="text-right">%</td><td /></tr>
        </tbody>
      </table>
      <table className="mt-4 w-full border-collapse">
        <thead><tr className="border-b border-black"><th className="text-left text-[12px]">Přehled SpO₂ a TF</th><th className="text-right">Celkem</th><th className="text-right">Na zádech</th><th className="text-right">Na boku</th></tr></thead>
        <tbody>
          <tr><td className={lab}>ODI (index):</td><td className="text-right">{n(odi)} /h</td><td className="text-right">/h</td><td className="text-right">/h</td></tr>
          <tr><td className={lab}>Průměrná SpO₂:</td><td className="text-right">{n(spMean)} %</td><td className="text-right">%</td><td className="text-right">%</td></tr>
          <tr><td className={lab}>Minimální SpO₂:</td><td className="text-right">{n(spMin)} %</td><td className="text-right">%</td><td className="text-right">%</td></tr>
          <tr><td className={lab}>SpO₂ Duration &lt; 90 %</td><td className="text-right">{n(t90)} % {ox.spo2_pod_90_min != null && <span className="text-[9px]">({n(ox.spo2_pod_90_min)} m)</span>}</td><td className="text-right">%</td><td className="text-right">%</td></tr>
          <tr><td className={lab}>SpO₂ Duration ≤ 88 %</td><td className="text-right">{n(ox.spo2_do_88_pct)} % {ox.spo2_do_88_min != null && <span className="text-[9px]">({n(ox.spo2_do_88_min)} m)</span>}</td><td className="text-right">%</td><td className="text-right">%</td></tr>
          <tr><td className={lab}>SpO₂ Duration &lt; 85 %</td><td className="text-right">{n(ox.spo2_pod_85_pct)} % {ox.spo2_pod_85_min != null && <span className="text-[9px]">({n(ox.spo2_pod_85_min)} m)</span>}</td><td className="text-right">%</td><td className="text-right">%</td></tr>
          <tr><td className={lab}>Průměrná TF:</td><td className="text-right">{n(ox.tf_prumer)} 1/min</td><td className="text-right">1/min</td><td className="text-right">1/min</td></tr>
          <tr><td className={lab}>Maximální TF:</td><td className="text-right">{n(ox.tf_max)} 1/min</td><td className="text-right">1/min</td><td className="text-right">1/min</td></tr>
          <tr><td className={lab}>Minimální TF:</td><td className="text-right">{n(ox.tf_min)} 1/min</td><td className="text-right">1/min</td><td className="text-right">1/min</td></tr>
        </tbody>
      </table>
      <div className="mt-5 space-y-1 text-[12px]">
        <p>Nemocný byl vyšetřen ve spánkovém centru pro susp. poruchy dýchání ve spánku. Monitorován polygrafickou metodou na přístroji <strong>{sh.device ?? "údaj chybí"}</strong>.</p>
        <p>Noční monitorací zjištěno <strong className="underline">AHI: {n(ahi)}</strong>{oa != null ? ` (${n(oa)} OA/hod; ${n(hy)} HY/hod; ${n(ma)} MA/hod; ${n(ca)} CA/hod)` : ""}.
          {odi != null && <> Přítomno <strong className="underline">{n(odi)} desaturací</strong> za hodinu spánku, nejnižší naměřená saturace {n(spMin)} %, průměrná saturace během celé noci {n(spMean)} %.</>}
          {t90 != null && <> Nemocný trávil <strong className="underline">{n(t90)} % doby spánku</strong> v saturacích pod 90 %.</>}
          {si != null && <> Během noci chrápal SI (Snore Index) {n(si)} %.</>}</p>
        <p className="pt-2 text-[14px] font-bold">Závěr: {s.conclusion ?? "údaj chybí"}</p>
      </div>
    </article>
  );
}

function Kv({ k, v, bold = false }: { k: string; v?: ReactNode; bold?: boolean }) {
  return <p className="grid grid-cols-[10rem_1fr] gap-2"><span className={bold ? "font-bold" : ""}>{k}</span><span>{v || ""}</span></p>;
}

/* ---------------- PSG ---------------- */
export function PsgSheet({ s }: { s: Study }) {
  const sh = s.sheet ?? {};
  const v = s.values;
  const p = s.patient; const nm = split(p.name);
  const a = sh.sleep_architecture ?? {};
  const stages: any[] = a.stadia ?? tableRows(s, "architektura_spanku").map((r) => ({ stadium: r[0], min: r[1], tst_pct: r[2] }));
  const rt = sh.respiratory_on_therapy ?? {};
  const resp: any[] = rt.radky_tst_nrem_rem ?? tableRows(s, "respirace_na_terapii").map((r) => ({ udalost: r[0], tst: r[1], nrem: r[2], rem: r[3] }));
  const hr: any[] = sh.heart_rate ?? [];
  const ar = sh.arousal ?? {};
  const dist: any[] = sh.spo2_distribution ?? [];
  const sp: any[] = sh.spo2_by_stage ?? [];
  const plms = sh.plms ?? {};
  const tit = sh.titration ?? {};
  const trt = a.trt_min ?? v.trt_min, tst = v.tst_min;
  const ahi = rt.ahi ?? v.ahi, odi = rt.odi ?? v.odi;
  return (
    <article data-testid="study-sheet-psg" className="sheet-a4-landscape mx-auto bg-white p-6 text-[10px] leading-tight text-black shadow-[var(--shadow-card)] print:shadow-none">
      <Letterhead right={<div className="flex items-start gap-8"><p className="text-[10px] leading-tight">Spánkové centrum Netroufalky 3<br />Brno 625 00</p><p className="text-[11px] leading-tight">Typ studie: {sh.study_label ?? (sh.subtype === "titration" ? "Titrace" : "Dg.")}<br />Číslo studie: {sh.study_number ?? ""}</p></div>} />
      <h2 className="my-2 text-center text-[20px] font-bold">Zpráva z polysomnografie</h2>
      <div className="grid grid-cols-[1.1fr_1.2fr_1fr_0.8fr_1fr] border border-black text-[10px]">
        <HeadCell k="Příjmení" v={nm.family} /><HeadCell k="Jméno" v={nm.given} /><HeadCell k="RČ" v={p.rc} /><HeadCell k="Datum narození" v={czDate(p.birth_date)} /><HeadCell k="Věk / Pohlaví" v={`${p.age ?? ""} / ${sexCs(p.sex)}`} />
        <HeadCell k="Datum vyšetření" v={czDate(s.date)} /><HeadCell k="Spánkový technik" v={sh.technician ?? ""} /><HeadCell k="AHI" v={n(ahi)} /><HeadCell k="ODI" v={n(odi)} /><HeadCell k="SI" v={n(rt.si)} />
      </div>
      <div className="mt-2 grid grid-cols-[0.9fr_1.4fr_0.9fr] gap-4">
        {/* levý sloupec */}
        <div className="space-y-2">
          <SecTitle>Architektura spánku</SecTitle>
          <p>Začátek <strong>{a.zacatek ?? ""}</strong> <span className="ml-6">Konec: <strong>{a.konec ?? ""}</strong></span></p>
          <table className="w-full border-collapse">
            <thead><tr><th /><th className={head}>[min]</th><th className={head}>[%]</th></tr></thead>
            <tbody>
              <tr><td className={lab}>Doba nahrávání (TRT)</td><td className={cell}>{n(trt)}</td><td className="border border-black" /></tr>
              <tr><td className={lab}>Doba mimo lůžko</td><td className={cell}>{n(a.doba_mimo_luzko_min)}</td><td className="border border-black" /></tr>
              <tr><td className={lab}>Efektivita spánku</td><td className="border border-black" /><td className={cell}>{n(a.efektivita_pct ?? v.sleep_efficiency_pct)}</td></tr>
              <tr><td className={lab}>Spánková latence</td><td className={cell}>{n(a.spankova_latence_min ?? v.sleep_latency_min)}</td><td className="border border-black" /></tr>
              <tr><td className={lab}>REM latence</td><td className={cell}>{n(a.rem_latence_min ?? v.rem_latency_min)}</td><td className="border border-black" /></tr>
              <tr><td className={lab}>WASO</td><td className={cell}>{n(a.waso_min)}</td><td className="border border-black" /></tr>
              <tr><td /><td className={head}>[min]</td><td className={head}>[TST%]</td></tr>
              {stages.map((st) => <tr key={st.stadium}><td className={lab}>{st.stadium}</td><td className={cell}>{n(st.min)}</td><td className={cell}>{n(st.tst_pct)}</td></tr>)}
              <tr><td className={lab}>Celková doba spánku (TST)</td><td className={cell}>{a.tst_text ?? hm(tst)}</td><td className="border border-black" /></tr>
            </tbody>
          </table>
          <SecTitle>Arousal profil</SecTitle>
          <table className="w-full border-collapse"><thead><tr><th /><th className={head}>Arousal index [/h]</th><th className={head}>Pohyb. [počet]</th><th className={head}>Resp. [počet]</th></tr></thead>
            <tbody><tr><td className={lab}>Celkem</td><td className={cell}>{n(ar.index_h)}</td><td className={cell}>{n(ar.pohyby)}</td><td className={cell}>{n(ar.respiracni)}</td></tr></tbody></table>
          <SecTitle>Tepová frekvence [BPM]</SecTitle>
          <table className="w-full border-collapse"><thead><tr><th /><th className={head}>Průměrná</th><th className={head}>Minimální</th><th className={head}>Maximální</th></tr></thead>
            <tbody>{(hr.length ? hr : ["TRT", "TST", "NREM", "REM"].map((f) => ({ faze: f }))).map((h) => <tr key={h.faze}><td className={lab}>{h.faze}</td><td className={cell}>{n(h.prumer)}</td><td className={cell}>{n(h.min)}</td><td className={cell}>{n(h.max)}</td></tr>)}</tbody></table>
          <SecTitle>PLMS profil</SecTitle>
          <table className="w-full border-collapse"><thead><tr><th /><th className={head}>Index [/h]</th></tr></thead>
            <tbody>{[["PLMS", plms.index_h], ["PLMS NREM", plms.nrem], ["PLMS REM", plms.rem]].map(([k, val]) => <tr key={String(k)}><td className={lab}>{k}</td><td className={cell}>{n(val)}</td></tr>)}</tbody></table>
        </div>
        {/* prostřední sloupec */}
        <div className="space-y-2">
          <SecTitle>Přehled respiračních událostí <span className="ml-4 font-bold">AHI: {n(ahi)}</span><span className="ml-4 font-bold">ODI: {n(odi)}</span></SecTitle>
          <table className="w-full border-collapse">
            <thead>
              <tr><th /><th colSpan={5} className={head}>Index [/h]</th><th className={head}>Počet</th><th colSpan={3} className={head}>Průměrná délka [sec]</th></tr>
              <tr><th /><th className={head}>TST</th><th className={head}>NREM</th><th className={head}>REM</th><th className={head}>Záda</th><th className={head}>Na boku</th><th className={head}>TST</th><th className={head}>NREM</th><th className={head}>REM</th><th className={head}>TST</th></tr>
            </thead>
            <tbody>
              {resp.map((r) => (
                <tr key={r.udalost}><td className={`${lab} ${/^Apnoe\/|^Apnoe a/.test(r.udalost) ? "font-semibold" : ""}`}>{r.udalost}</td>
                  <td className={cell}>{n(r.tst)}</td><td className={cell}>{n(r.nrem)}</td><td className={cell}>{n(r.rem)}</td><td className={cell}>{n(r.zada)}</td><td className={cell}>{n(r.bok)}</td>
                  <td className={cell}>{n(r.pocet_tst)}</td><td className={cell}>{n(r.delka_nrem)}</td><td className={cell}>{n(r.delka_rem)}</td><td className={cell}>{n(r.delka_tst)}</td></tr>
              ))}
            </tbody>
          </table>
          <SecTitle>Vliv pozice těla</SecTitle>
          <table className="w-full border-collapse">
            <thead><tr><th /><th colSpan={2} className={head}>Doba spánku [min]</th><th colSpan={2} className={head}>RDI [/h]</th><th colSpan={2} className={head}>IPD [/h]</th></tr>
              <tr><th /><th className={head}>Záda</th><th className={head}>Na boku</th><th className={head}>Záda</th><th className={head}>Na boku</th><th className={head}>Záda</th><th className={head}>Na boku</th></tr></thead>
            <tbody>{["NREM", "REM"].map((f) => { const r = (sh.body_position ?? {})[f.toLowerCase()] ?? {}; return <tr key={f}><td className={lab}>{f}</td><td className={cell}>{n(r.doba_zada)}</td><td className={cell}>{n(r.doba_bok)}</td><td className={cell}>{n(r.rdi_zada)}</td><td className={cell}>{n(r.rdi_bok)}</td><td className={cell}>{n(r.ipd_zada)}</td><td className={cell}>{n(r.ipd_bok)}</td></tr>; })}</tbody>
          </table>
          <SecTitle>Saturace O₂ v krvi (SpO₂)</SecTitle>
          <div className="grid grid-cols-[1.3fr_1fr] gap-3">
            <table className="w-full border-collapse"><thead><tr><th className={head}>Rozsah [%]</th><th className={head}>TST</th><th className={head}>NREM</th><th className={head}>REM</th></tr></thead>
              <tbody>{(dist.length ? dist : ["<90%", "<88%", "<85%", "<70%", "<60%"].map((r) => ({ rozsah: r }))).map((d) => <tr key={d.rozsah}><td className={lab}>{d.rozsah}</td><td className={cell}>{n(d.tst)}</td><td className={cell}>{n(d.nrem)}</td><td className={cell}>{n(d.rem)}</td></tr>)}</tbody></table>
            <table className="w-full border-collapse"><thead><tr><th /><th className={head}>Průměr</th><th className={head}>Min</th></tr></thead>
              <tbody>{(sp.length ? sp : ["Sleep", "NREM", "REM"].map((f) => ({ faze: f }))).map((d) => <tr key={d.faze}><td className={lab}>{d.faze}</td><td className={cell}>{n(d.prumer)}</td><td className={cell}>{n(d.min)}</td></tr>)}</tbody></table>
          </div>
        </div>
        {/* pravý sloupec */}
        <div className="space-y-2">
          <SecTitle>Cheyne-Stokes dýchání</SecTitle>
          <table className="w-full border-collapse"><tbody>
            <tr><td className={lab}>TST [%]</td><td className={cell}>{n(rt.cheyne_stokes?.tst_pct)}</td></tr>
            <tr><td className={lab}>TST [min]</td><td className={cell}>{n(rt.cheyne_stokes?.tst_min)}</td></tr></tbody></table>
          <SecTitle>Další údaje</SecTitle>
          <p className="grid grid-cols-[6rem_1fr]"><span>ESS</span><span>{n(sh.ess ?? p.ess_last)} b.</span></p>
          <p className="grid grid-cols-[6rem_1fr]"><span>Obvod krku</span><span>{n(sh.anthropometry?.obvod_krku_cm ?? p.neck_cm)} cm</span></p>
          {sh.signals && <p><span className="underline">Nahrávané signály:</span> {sh.signals}</p>}
          {tit.maska && <p><span className="underline">Maska:</span> {tit.maska}</p>}
          {tit.zvlhcovac && <p><span className="underline">Zvlhčovač:</span> {tit.zvlhcovac}</p>}
        </div>
      </div>
      <div className="mt-3 border border-black p-2 text-[11px]">
        {tit.prubeh && <p><span className="font-semibold underline">Provedeno nastavení léčby přetlakovou ventilací.</span> <span className="font-semibold">Průběh titrace:</span> {tit.prubeh}</p>}
        <p className="mt-1"><span className="font-semibold">RES.:</span> {s.conclusion ?? "údaj chybí"}</p>
      </div>
    </article>
  );
}

function HeadCell({ k, v }: { k: string; v?: ReactNode }) {
  return <p className="border border-black px-1.5 py-1"><span className="block text-[9px]">{k}:</span><span className="font-semibold">{v || ""}</span></p>;
}
function SecTitle({ children }: { children: ReactNode }) {
  return <h3 className="border-b border-black pb-0.5 text-[11px] font-bold">{children}</h3>;
}
