"use client";

// Kalendář objednávání pacientů (#70): týden nebo den, objednání kliknutím na volný čas, vyhledání pacienta,
// přesun a zrušení. Pravidla a kolize hlídá backend (`/appointments`); tady se ukazují srozumitelně.
// Pacient je vždy pseudonym (S001 · žena · 72 let).
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { CalendarPlus, CalendarX, ChevronLeft, ChevronRight, Search, X } from "lucide-react";
import { PatientSearch, type Picked } from "@/components/patient-search";
import { Button, Card, ErrorBox, PageHeader, linkButton } from "@/components/ui";
import { ApiError, api, postJson } from "@/lib/api";
import { SimDot } from "@/components/sim-dot";
import { CalendarTodos } from "@/components/calendar-todos";
import { PatientName } from "@/lib/patient-names";

type Sms = { status: string; provider?: string };
type Appt = {
  id: string; patient_id: string; display: string; start: string; end: string; minutes: number; kind: string; kind_label: string;
  resource: string | null; note: string | null; status: string; source: string; sms?: Sms;
  nis?: string; // stav odeslání změny do NIS přes konektor (#72)
  confirmation?: "pending" | "confirmed" | "unclear" | null; // potvrzení účasti SMS odpovědí „OK“ (docs/26 §7)
};
const CONFIRM: Record<string, { text: string; short: string; cls: string }> = {
  confirmed: { text: "účast potvrzená (odpověď OK)", short: "✓ OK", cls: "text-ok" },
  pending: { text: "SMS odeslána, čeká na odpověď OK", short: "čeká na OK", cls: "text-muted" },
  unclear: { text: "nejasná odpověď, kontaktujte pacienta", short: "? odpověď", cls: "text-warn" },
};
type Contact = { has_contact: boolean; phone_masked: string | null };

const SMS_CS: Record<string, string> = {
  delivered: "SMS pacientovi odeslána.", no_contact: "SMS neodešla: pacient nemá uložený telefon se souhlasem.",
  not_requested: "SMS se neposílala.", already_sent: "SMS o tomto termínu už byla odeslána.", not_needed: "",
};
const nisNote = (n?: string) => (n === "delivered" ? "Předáno do NIS." : n === "failed" ? "Do NIS se nepodařilo předat, zkuste to znovu." : "");
const smsNote = (s?: Sms) => (s ? SMS_CS[s.status] ?? "SMS se nepodařilo odeslat, zkontrolujte telefon pacienta." : "");
type Meta = { kinds: { code: string; label: string; minutes: number; resources: string[] }[]; today: string };

const DAYS = ["Po", "Út", "St", "Čt", "Pá"];
const OPEN = 7 * 60, CLOSE = 16 * 60, PX = 1.4; // pracovní doba ambulance (návrh, docs/21), výška 1 minuty v px
const LAB = new Set(["psg", "titrace"]);

const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const parseDay = (iso: string) => new Date(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)), 12);
const addDays = (iso: string, n: number) => { const d = parseDay(iso); d.setDate(d.getDate() + n); return dayKey(d); };
const mondayOf = (iso: string) => addDays(iso, -((parseDay(iso).getDay() + 6) % 7));
const mins = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const czShort = (iso: string) => `${Number(iso.slice(8, 10))}. ${Number(iso.slice(5, 7))}.`;
const czLong = (iso: string) => `${DAYS[(parseDay(iso).getDay() + 6) % 7] ?? "Ne"} ${czShort(iso)} ${iso.slice(0, 4)}`;

const REASONS: Record<string, string> = {
  in_the_past: "Termín nelze objednat do minulosti.", weekend: "Ambulance o víkendu neordinuje.",
  outside_hours: "Termín je mimo pracovní dobu ambulance (7:00 až 16:00).", bad_step: "Čas musí začínat po čtvrthodinách.",
  outside_lab_hours: "Nástup na hospitalizaci (diagnostika, titrace) je vždy ve 13:00.", closed_day: "Tento den má ambulance zavřeno.", resource_not_for_kind: "Tento druh termínu nejde na vybraný zdroj.",
  bad_duration: "Délka termínu není platná.", appointment_cancelled: "Zrušený termín nejde měnit.", patient_not_found: "Pacient nenalezen.",
};
function explain(e: unknown): string {
  if (e instanceof ApiError) {
    if (e.message === "conflict") {
      const c = (e.data as { conflicts?: Appt[] } | undefined)?.conflicts?.[0];
      const why = c && "reason" in c && (c as Appt & { reason: string }).reason === "patient_busy" ? "Pacient má v tu dobu jiný termín" : "Zdroj je v tu dobu obsazen";
      return c ? `${why}: ${c.display}, ${czShort(c.start)} ${c.start.slice(11)} až ${c.end.slice(11)}${c.resource ? ` (${c.resource})` : ""}.` : "Termín se kryje s jiným.";
    }
    return REASONS[e.message] ?? `Uložení se nepodařilo (${e.message}).`;
  }
  return "Server neodpovídá.";
}

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-40 flex items-start justify-center overflow-y-auto overscroll-contain bg-black/40 p-3 sm:p-8"
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div role="dialog" aria-modal="true" aria-label={title} className="w-full max-w-xl rounded-xl border border-line bg-white p-5 shadow-xl">
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="text-xl font-bold">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Zavřít" className="inline-flex size-10 items-center justify-center rounded-md hover:bg-surface"><X className="size-5" /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

const field = "h-11 w-full rounded-md border border-line bg-surface px-3 text-[0.95rem] focus:border-primary focus:bg-white focus:outline-none";
const pill = (on: boolean) => `min-h-11 rounded-md border px-3 text-[0.95rem] font-medium ${on ? "border-primary bg-primary text-white" : "border-line bg-white hover:bg-primary-soft"}`;

/** Objednání nového termínu nebo přesun existujícího. Volné časy se berou ze serveru, ať nejde vybrat obsazený. */
type Ctx = { nis: string; nis_error: string | null; exchange: string;
  items: { start: string; end: string; title: string; department: string; category: string; source: string }[];
  hints: { severity: "warn" | "info"; code: string; text: string }[] };

const cz = (iso: string) => { const [d, t] = iso.split("T"); const [, m, dd] = d.split("-"); return `${Number(dd)}. ${Number(m)}. ${t}`; };

/** Co dalšího pacient má (spánkové centrum + jiná oddělení z NIS) a upozornění pro lékaře. Objednávku neblokuje. */
function PatientContext({ patientId, start, kind, ignoreId }: { patientId: string; start: string; kind: string; ignoreId?: string }) {
  const [ctx, setCtx] = useState<Ctx | null>(null);
  useEffect(() => {
    let live = true;
    const q = new URLSearchParams({ patient_id: patientId, start, kind, ...(ignoreId ? { ignore_id: ignoreId } : {}) });
    api<Ctx>(`/appointments/context?${q}`).then((c) => live && setCtx(c)).catch(() => live && setCtx(null));
    return () => { live = false; };
  }, [patientId, start, kind, ignoreId]);
  if (!ctx) return null;
  const upcoming = ctx.items.filter((i) => i.end >= start.slice(0, 10)).slice(0, 6);
  return (
    <section aria-label="Další vyšetření pacienta" data-testid="patient-context" className="space-y-2 rounded-md border border-line p-3">
      <p className="text-sm font-semibold">Další vyšetření pacienta</p>
      {ctx.hints.map((h, i) => (
        <p key={i} role={h.severity === "warn" ? "alert" : undefined} className={`rounded-md px-3 py-2 text-[0.9rem] ${h.severity === "warn" ? "bg-warn-soft text-warn" : "bg-surface"}`}>{h.text}</p>
      ))}
      {upcoming.length > 0 ? (
        <ul className="divide-y divide-line text-[0.9rem]">
          {upcoming.map((i, n) => (
            <li key={n} className="flex flex-wrap gap-x-3 py-1.5">
              <span className="w-28 shrink-0 tabular-nums text-muted">{cz(i.start)}</span>
              <span className="font-medium">{i.title}</span>
              <span className="text-muted">{i.department}</span>
            </li>
          ))}
        </ul>
      ) : <p className="text-[0.9rem] text-muted">Jiná naplánovaná vyšetření nemá.</p>}
      {ctx.nis_error && <p className="text-[0.85rem] text-warn">Rozvrh jiných oddělení z nemocničního systému se nepodařilo načíst.</p>}
      <SimDot />
    </section>
  );
}

function BookDialog({ meta, edit, initial, onClose, onSaved }: {
  meta: Meta; edit?: Appt; initial: { patient?: Picked; date: string; time?: string }; onClose: () => void; onSaved: (a: Appt) => void;
}) {
  const [patient, setPatient] = useState<Picked | undefined>(edit ? { id: edit.patient_id, display: edit.display } : initial.patient);
  const [pick, setPick] = useState(false);
  const [kind, setKind] = useState(edit?.kind ?? "kontrola-pap");
  const kindInfo = meta.kinds.find((k) => k.code === kind) ?? meta.kinds[0];
  const [resource, setResource] = useState(edit?.resource ?? kindInfo.resources[0]);
  const [date, setDate] = useState(edit?.start.slice(0, 10) ?? initial.date);
  const [time, setTime] = useState(edit?.start.slice(11) ?? initial.time ?? "");
  const [minutes, setMinutes] = useState(edit?.minutes ?? kindInfo.minutes);
  const [note, setNote] = useState(edit?.note ?? "");
  const [free, setFree] = useState<string[] | null>(null);
  const [notify, setNotify] = useState(true);
  const [contact, setContact] = useState<Contact | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lab = LAB.has(kind);

  useEffect(() => {
    let live = true;
    api<{ resources: Record<string, string[]> }>(`/appointments/slots?day=${date}&kind=${kind}&resource=${encodeURIComponent(resource)}&minutes=${minutes}`)
      .then((r) => {
        if (!live) return;
        const own = edit && edit.start.slice(0, 10) === date && edit.resource === resource ? [edit.start] : [];
        setFree([...new Set([...(r.resources[resource] ?? []), ...own])].sort().map((s) => s.slice(11)));
      })
      .catch(() => live && setFree([]));
    return () => { live = false; };
  }, [date, kind, resource, minutes, edit]);

  useEffect(() => {
    if (!patient) return;
    let live = true;
    api<Contact>(`/patients/${patient.id}/contact`).then((c) => live && setContact(c)).catch(() => live && setContact(null));
    return () => { live = false; };
  }, [patient]);

  function chooseKind(code: string) {
    const k = meta.kinds.find((x) => x.code === code)!;
    setKind(code); setResource(k.resources.includes(resource) ? resource : k.resources[0]); setMinutes(k.minutes); setTime("");
  }

  async function save() {
    setBusy(true); setError(null);
    const start = `${date}T${time}`;
    try {
      const a = edit
        ? await postJson<Appt>(`/appointments/${edit.id}`, { start, kind, minutes, resource, note, notify }, "PUT")
        : await postJson<Appt>("/appointments", { patient_id: patient!.id, start, kind, minutes, resource, note: note || undefined, notify });
      onSaved(a);
    } catch (e) { setError(explain(e)); }
    setBusy(false);
  }

  return (
    <Modal title={edit ? "Změnit termín" : "Nová objednávka"} onClose={onClose}>
      <div className="space-y-4">
        <div>
          <p className="mb-1 text-sm font-semibold">Pacient</p>
          {patient ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-md bg-primary-soft px-3 py-2 font-semibold">{patient.display}</span>
              {!edit && <Button variant="ghost" size="sm" onClick={() => setPick(true)}>Změnit</Button>}
            </div>
          ) : (
            <Button variant="secondary" onClick={() => setPick(true)}><Search className="size-4" aria-hidden="true" />Vyhledat pacienta</Button>
          )}
        </div>
        <fieldset>
          <legend className="mb-1 text-sm font-semibold">Druh termínu</legend>
          <div className="flex flex-wrap gap-2">
            {meta.kinds.map((k) => <button key={k.code} type="button" aria-pressed={kind === k.code} onClick={() => chooseKind(k.code)} className={pill(kind === k.code)}>{k.label}</button>)}
          </div>
        </fieldset>
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="text-sm font-semibold">Datum
            <input type="date" value={date} min={meta.today} onChange={(e) => { setDate(e.target.value); setTime(""); }} className={`${field} mt-1 font-normal`} />
          </label>
          <label className="text-sm font-semibold">{lab ? "Pokoj" : "Ambulance"}
            <select value={resource} onChange={(e) => { setResource(e.target.value); setTime(""); }} className={`${field} mt-1 font-normal`}>
              {kindInfo.resources.map((r) => <option key={r}>{r}</option>)}
            </select>
          </label>
          <label className="text-sm font-semibold">Délka
            <select value={minutes} onChange={(e) => { setMinutes(Number(e.target.value)); setTime(""); }} className={`${field} mt-1 font-normal`}>
              {[...new Set(lab ? [minutes] : [15, 20, 30, 45, 60, 90, 120, minutes])].sort((a, b) => a - b).map((m) => <option key={m} value={m}>{m >= 120 ? `${m / 60} h` : `${m} min`}</option>)}
            </select>
          </label>
        </div>
        <fieldset>
          <legend className="mb-1 text-sm font-semibold">Čas začátku <span className="font-normal text-muted">(volné termíny)</span></legend>
          {free === null ? <p className="text-muted">Načítám volné časy…</p> : free.length === 0 ? (
            <p className="rounded-md bg-surface p-3 text-muted">V tento den není na vybraném zdroji nic volného. Zkuste jiný den, ambulanci nebo kratší délku.</p>
          ) : (
            <div className="flex max-h-44 flex-wrap gap-1.5 overflow-y-auto" role="group" aria-label="Volné časy">
              {free.map((t) => <button key={t} type="button" aria-pressed={time === t} onClick={() => setTime(t)} className={pill(time === t)}>{t}</button>)}
            </div>
          )}
        </fieldset>
        {patient && <PatientContext patientId={patient.id} start={`${date}T${time || (lab ? "13:00" : "08:00")}`} kind={kind} ignoreId={edit?.id} />}
        <label className="block text-sm font-semibold">Poznámka
          <input value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} placeholder="např. přinést výsledek ORL" className={`${field} mt-1 font-normal`} />
        </label>
        <label className="flex items-start gap-3 rounded-md border border-line bg-surface p-3">
          <input type="checkbox" checked={notify} onChange={(e) => setNotify(e.target.checked)} className="mt-1 size-5" />
          <span>
            <span className="font-semibold">Poslat pacientovi SMS {edit ? "o změně" : "s potvrzením termínu"}</span>
            <span className="block text-sm text-muted">
              {contact === null ? "Stav telefonu se nepodařilo zjistit."
                : contact.has_contact ? `Telefon se souhlasem je uložen (${contact.phone_masked}). Den před termínem odejde ještě připomínka.`
                : "Pacient nemá uložený telefon se souhlasem, SMS se pravděpodobně neodešle. Telefon doplníte v detailu pacienta."}
            </span>
          </span>
        </label>
        <ErrorBox error={error} />
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>Zavřít</Button>
          <Button onClick={save} disabled={busy || !patient || !time}>{busy ? "Ukládám…" : edit ? "Uložit změnu" : "Objednat"}</Button>
        </div>
      </div>
      <PatientSearch open={pick} onClose={() => setPick(false)} title="Vybrat pacienta k objednání"
        actions={(p) => <Button size="sm" onClick={() => { setPatient(p); setPick(false); }}>Vybrat</Button>} />
    </Modal>
  );
}

/** Hromadné zrušení termínů (#72): nemoc lékaře, svátek. Nejdřív náhled, kolik termínů a pacientů to zasáhne. */
function BulkCancelDialog({ today, onClose, onDone }: { today: string; onClose: () => void; onDone: (msg: string) => void }) {
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState("");
  const [resource, setResource] = useState("");
  const [reason, setReason] = useState("");
  const [notify, setNotify] = useState(true);
  const [preview, setPreview] = useState<Appt[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const end = to || from;
  useEffect(() => {
    if (!from || end < from) return;
    let on = true;
    api<Appt[]>(`/appointments?from=${from}T00:00&to=${addDays(end, 1)}T00:00`)
      .then((r) => { if (on) setPreview(r.filter((a) => a.status !== "cancelled" && (!resource || a.resource === resource))); })
      .catch(() => { if (on) setPreview(null); });
    return () => { on = false; };
  }, [from, end, resource]);
  const patients = new Set((preview ?? []).map((a) => a.patient_id)).size;
  async function go() {
    setBusy(true); setError(null);
    try {
      const r = await postJson<{ cancelled: number; patients: number; sms: Record<string, string> }>("/appointments/bulk-cancel",
        { date_from: from, date_to: to || null, resource: resource || null, reason: reason.trim(), notify });
      const sent = Object.values(r.sms).filter((s) => s === "delivered").length;
      onDone(`Hromadně zrušeno. Termínů: ${r.cancelled}, pacientů: ${r.patients}.${notify ? ` SMS odeslané: ${sent}.` : " SMS se neposílaly."}`);
    } catch (e) {
      setError(e instanceof ApiError && e.status === 403 ? "Hromadně rušit termíny smí jen lékař nebo správce." : explain(e));
      setBusy(false);
    }
  }
  return (
    <Modal title="Hromadně zrušit termíny" onClose={onClose}>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1 text-sm font-semibold">Od<input type="date" min={today} value={from} onChange={(e) => setFrom(e.target.value)} className={field} data-testid="bulk-from" /></label>
        <label className="flex flex-col gap-1 text-sm font-semibold">Do (volitelné)<input type="date" min={from} value={to} onChange={(e) => setTo(e.target.value)} className={field} /></label>
        <label className="flex flex-col gap-1 text-sm font-semibold sm:col-span-2">Kde
          <select value={resource} onChange={(e) => setResource(e.target.value)} className={field} data-testid="bulk-resource">
            <option value="">Všechny ambulance a lůžka</option>
            <option>Ambulance 1</option><option>Ambulance 2</option>
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm font-semibold sm:col-span-2">Důvod (interní, pacient ho neuvidí)
          <input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} placeholder="např. nemoc lékaře" className={field} data-testid="bulk-reason" />
        </label>
      </div>
      <label className="mt-3 flex min-h-11 items-center gap-3"><input type="checkbox" checked={notify} onChange={(e) => setNotify(e.target.checked)} className="size-5" />Poslat pacientům SMS (každému jednu za všechny jeho termíny)</label>
      <p className="mt-2 rounded-md bg-surface px-3 py-2" data-testid="bulk-preview" aria-live="polite">
        {end < from ? "Datum „do“ musí být stejné nebo pozdější." : preview === null ? "Počítám dotčené termíny…"
          : preview.length === 0 ? "V tomto období nejsou žádné objednané termíny." : `Zruší se termínů: ${preview.length}, pacientů: ${patients}.`}
      </p>
      <ErrorBox error={error} />
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>Zpět</Button>
        <Button variant="danger" onClick={go} disabled={busy || !preview?.length || reason.trim().length < 3 || end < from}>
          {busy ? "Ruším…" : "Zrušit termíny"}</Button>
      </div>
    </Modal>
  );
}

function DetailDialog({ a, onClose, onEdit, onCancelled }: { a: Appt; onClose: () => void; onEdit: () => void; onCancelled: (r: Appt) => void }) {
  const [confirm, setConfirm] = useState(false);
  const [notify, setNotify] = useState(true);
  const [error, setError] = useState<string | null>(null);
  async function cancel() {
    try { onCancelled(await api<Appt>(`/appointments/${a.id}?notify=${notify}`, { method: "DELETE" })); } catch (e) { setError(explain(e)); }
  }
  return (
    <Modal title="Termín" onClose={onClose}>
      <dl className="grid grid-cols-[8rem_1fr] gap-x-3 gap-y-2">
        <dt className="text-muted">Pacient</dt><dd className="font-semibold"><PatientName id={a.patient_id} display={a.display} /> <span className="font-normal text-muted">{a.display}</span></dd>
        <dt className="text-muted">Druh</dt><dd>{a.kind_label}</dd>
        <dt className="text-muted">Kdy</dt><dd>{czLong(a.start)}, {a.start.slice(11)} až {a.end.slice(11)}{a.end.slice(0, 10) !== a.start.slice(0, 10) && ` (${czShort(a.end)})`}</dd>
        <dt className="text-muted">{LAB.has(a.kind) ? "Pokoj" : "Ambulance"}</dt><dd>{a.resource ?? "neurčeno"}</dd>
        {a.note && (<><dt className="text-muted">Poznámka</dt><dd>{a.note}</dd></>)}
        <dt className="text-muted">Potvrzení</dt>
        <dd data-testid="appt-confirmation" className={a.confirmation ? `font-semibold ${CONFIRM[a.confirmation].cls}` : "text-muted"}>
          {a.confirmation ? CONFIRM[a.confirmation].text : "zatím nevyžádáno (SMS odchází 4 dny před termínem)"}</dd>
      </dl>
      <ErrorBox error={error} />
      {confirm ? (
        <div className="mt-5 rounded-md border border-red-200 bg-bad-soft p-3">
          <p className="font-semibold">Opravdu zrušit termín?</p>
          <label className="mt-2 flex min-h-11 items-center gap-3"><input type="checkbox" checked={notify} onChange={(e) => setNotify(e.target.checked)} className="size-5" />Poslat pacientovi SMS o zrušení</label>
          <div className="mt-2 flex gap-2"><Button variant="danger" onClick={cancel}>Ano, zrušit</Button><Button variant="ghost" onClick={() => setConfirm(false)}>Ne</Button></div>
        </div>
      ) : (
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <Link href={`/pacienti/${a.patient_id}`} className={linkButton("ghost")}>Otevřít pacienta</Link>
          <Button variant="danger" onClick={() => setConfirm(true)}>Zrušit termín</Button>
          <Button onClick={onEdit}>Přesunout nebo změnit</Button>
        </div>
      )}
    </Modal>
  );
}

/** Rozdělí překrývající se termíny dne do sloupců vedle sebe. */
function lanes(items: Appt[]): Map<string, { lane: number; of: number }> {
  const out = new Map<string, { lane: number; of: number }>();
  const sorted = [...items].sort((a, b) => a.start.localeCompare(b.start));
  let group: Appt[] = [], groupEnd = "";
  const flush = () => { group.forEach((a) => { const o = out.get(a.id)!; out.set(a.id, { ...o, of: Math.max(...group.map((g) => out.get(g.id)!.lane)) + 1 }); }); group = []; };
  for (const a of sorted) {
    if (group.length && a.start >= groupEnd) flush();
    const used = new Set(group.filter((g) => g.end > a.start).map((g) => out.get(g.id)!.lane));
    let lane = 0; while (used.has(lane)) lane++;
    out.set(a.id, { lane, of: 1 }); group.push(a); groupEnd = group.length === 1 || a.end > groupEnd ? a.end : groupEnd;
  }
  flush();
  return out;
}

export function Calendar() {
  const params = useSearchParams();
  const [meta, setMeta] = useState<Meta | null>(null);
  const [view, setView] = useState<"tyden" | "den">("tyden");
  const [anchor, setAnchor] = useState("");
  const [items, setItems] = useState<Appt[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [book, setBook] = useState<{ edit?: Appt; date: string; time?: string; patient?: Picked } | null>(null);
  const [detail, setDetail] = useState<Appt | null>(null);
  const [find, setFind] = useState(false);
  const [focus, setFocus] = useState<Picked | null>(null);
  const [theirs, setTheirs] = useState<Appt[]>([]);
  const [resFilter, setResFilter] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [bulk, setBulk] = useState(false);
  const [closed, setClosed] = useState<Record<string, string>>({}); // den → důvod (zavřeno, nejde objednat)

  useEffect(() => {
    api<Meta>("/appointments/meta").then((m) => {
      setMeta(m); setAnchor(m.today);
      if (window.matchMedia("(max-width: 767px)").matches) setView("den");
      const nw = params.get("novy");
      if (nw) setBook({ date: m.today, patient: { id: nw, display: nw } });
      const pc = params.get("pacient");
      if (pc) setFocus({ id: pc, display: pc });
    }).catch((e: Error) => setError(e.message));
  }, [params]);

  const days = useMemo(() => {
    if (!anchor) return [];
    return view === "den" ? [anchor] : Array.from({ length: 5 }, (_, i) => addDays(mondayOf(anchor), i));
  }, [anchor, view]);

  const load = useCallback(() => {
    if (!days.length) return;
    api<Appt[]>(`/appointments?from=${days[0]}T00:00&to=${addDays(days[days.length - 1], 1)}T00:00`)
      .then((r) => { setItems(r); setError(null); }).catch((e: Error) => setError(e.message));
    api<{ day: string; reason: string }[]>(`/calendar/closed-days?from=${days[0]}&to=${addDays(days[days.length - 1], 1)}`)
      .then((r) => setClosed(Object.fromEntries(r.map((x) => [x.day, x.reason])))).catch(() => undefined);
  }, [days]);
  /** Zavřít den (nic nejde objednat) nebo ho znovu otevřít. Už objednané termíny zůstávají, zruší se hromadně. */
  async function toggleClosed(d: string) {
    try {
      if (d in closed) {
        if (!window.confirm(`Otevřít ${czLong(d)} pro objednávání?`)) return;
        await api(`/calendar/closed-days/${d}`, { method: "DELETE" });
        setNotice(`${czLong(d)}: den je znovu otevřený.`);
      } else {
        const reason = window.prompt(`Zavřít ${czLong(d)}? Důvod (nepovinný, vidí jen personál):`, "");
        if (reason === null) return;
        const r = await postJson<{ booked: number }>("/calendar/closed-days", { day: d, reason });
        setNotice(`${czLong(d)}: zavřeno, nejde objednat.${r.booked ? ` Na tento den je už objednáno ${r.booked} termínů, zrušte je přes Hromadně zrušit.` : ""}`);
      }
      load();
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
  }
  useEffect(() => { load(); const t = setInterval(load, 30000); return () => clearInterval(t); }, [load]);

  useEffect(() => {
    if (!focus || !meta) return;
    api<Appt[]>(`/appointments?patient_id=${focus.id}&from=${meta.today}T00:00&to=2100-01-01T00:00`).then(setTheirs).catch(() => setTheirs([]));
  }, [focus, meta, items]);

  const step = view === "den" ? 1 : 7;
  const shown = items.filter((a) => !resFilter || a.resource === resFilter || (!a.resource && resFilter === "Ambulance 1"));
  const rows = Array.from({ length: (CLOSE - OPEN) / 30 }, (_, i) => OPEN + i * 30);
  const range = days.length ? (days.length === 1 ? czLong(days[0]) : `${czShort(days[0])} až ${czShort(days[4])} ${days[4].slice(0, 4)}`) : "";
  const resources = ["Ambulance 1", "Ambulance 2"];

  if (!meta) return <div className="space-y-4"><PageHeader title="Kalendář" /><ErrorBox error={error} />{!error && <p className="text-muted">Načítám…</p>}</div>;

  return (
    <div className="space-y-4">
      <PageHeader title="Kalendář objednávek" sub="Objednávání pacientů do ambulance a na lůžka spánkové laboratoře. Kliknutím na volný čas objednáte pacienta."
        actions={<>
          <Button variant="secondary" onClick={() => setFind(true)}><Search className="size-4" aria-hidden="true" />Najít pacienta</Button>
          <Button variant="secondary" onClick={() => setBulk(true)}><CalendarX className="size-4" aria-hidden="true" />Hromadně zrušit</Button>
          <Button onClick={() => setBook({ date: anchor })}><CalendarPlus className="size-4" aria-hidden="true" />Nová objednávka</Button>
        </>} />
      <ErrorBox error={error} />
      {notice && (
        <p role="status" className="flex items-center justify-between gap-3 rounded-md border border-line bg-primary-soft p-3">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)} className="min-h-11 px-2 text-sm font-semibold text-primary underline">Skrýt</button>
        </p>
      )}

      <CalendarTodos today={meta.today} />

      {focus && (
        <Card title={`Termíny pacienta ${focus.display}`} actions={<Button variant="ghost" size="sm" onClick={() => setFocus(null)}>Zavřít</Button>}>
          {theirs.length === 0 ? <p className="text-muted">Pacient nemá žádný budoucí termín.</p> : (
            <ul className="flex flex-wrap gap-2">
              {theirs.map((a) => (
                <li key={a.id}><button type="button" onClick={() => { setAnchor(a.start.slice(0, 10)); setDetail(a); }} className={pill(false)}>
                  {czLong(a.start.slice(0, 10))} {a.start.slice(11)} · {a.kind_label}
                </button></li>
              ))}
            </ul>
          )}
          <div className="mt-3"><Button size="sm" onClick={() => setBook({ date: anchor, patient: focus })}>Objednat dalšího</Button></div>
        </Card>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Button variant="secondary" size="sm" onClick={() => setAnchor(addDays(anchor, -step))}><ChevronLeft className="size-4" aria-hidden="true" />Předchozí</Button>
        <Button variant="secondary" size="sm" onClick={() => setAnchor(meta.today)}>Dnes</Button>
        <Button variant="secondary" size="sm" onClick={() => setAnchor(addDays(anchor, step))}>Další<ChevronRight className="size-4" aria-hidden="true" /></Button>
        <h2 className="mx-2 text-lg font-bold tabular-nums" aria-live="polite">{range}</h2>
        <div className="ml-auto flex flex-wrap gap-2">
          <select aria-label="Ambulance" value={resFilter} onChange={(e) => setResFilter(e.target.value)} className={`${field} !h-10 w-auto`}>
            <option value="">Obě ambulance</option>{resources.map((r) => <option key={r}>{r}</option>)}
          </select>
          <div className="inline-flex rounded-md ring-1 ring-inset ring-line" role="group" aria-label="Zobrazení">
            {(["tyden", "den"] as const).map((v) => <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)} className={`min-h-10 px-4 text-[0.9rem] font-semibold first:rounded-l-md last:rounded-r-md ${view === v ? "bg-primary text-white" : "bg-white hover:bg-primary-soft"}`}>{v === "tyden" ? "Týden" : "Den"}</button>)}
          </div>
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl border border-line bg-white shadow-[var(--shadow-card)]" tabIndex={0} role="region" aria-label="Kalendář ambulance">
        <div className="grid min-w-[640px]" style={{ gridTemplateColumns: `3.5rem repeat(${days.length}, minmax(0, 1fr))` }}>
          <div />
          {days.map((d) => (
            <div key={d} className={`border-l border-line px-2 py-2 text-center ${d === meta.today ? "bg-primary-soft font-bold" : "font-semibold"}`}>
              <button type="button" className="min-h-9 w-full" onClick={() => { setAnchor(d); setView("den"); }} aria-label={`Zobrazit den ${czLong(d)}`}>
                {DAYS[(parseDay(d).getDay() + 6) % 7]} {czShort(d)}
              </button>
              {d in closed && <span className="block text-xs font-bold uppercase text-bad" title={closed[d] || undefined} data-testid="day-closed">Zavřeno{closed[d] ? `: ${closed[d]}` : ""}</span>}
              {d >= meta.today && (
                <button type="button" onClick={() => void toggleClosed(d)} data-testid="day-close-toggle"
                  className="min-h-8 text-xs font-semibold text-muted underline hover:text-primary">{d in closed ? "Otevřít den" : "Zavřít den"}</button>
              )}
            </div>
          ))}
          <div className="relative" style={{ height: (CLOSE - OPEN) * PX }}>
            {rows.map((m) => <span key={m} className="absolute right-2 -translate-y-1/2 text-xs tabular-nums text-muted" style={{ top: (m - OPEN) * PX, display: m === OPEN ? "none" : undefined }}>{hhmm(m)}</span>)}
          </div>
          {days.map((d) => {
            const dayItems = shown.filter((a) => a.start.slice(0, 10) === d && !LAB.has(a.kind) && mins(a.start.slice(11)) < CLOSE);
            const lay = lanes(dayItems);
            const past = d < meta.today || d in closed;
            return (
              <div key={d} className={`relative border-l border-line ${d in closed ? "bg-[repeating-linear-gradient(45deg,transparent,transparent_8px,var(--color-surface)_8px,var(--color-surface)_16px)]" : ""}`} style={{ height: (CLOSE - OPEN) * PX }}>
                {rows.map((m) => (
                  <button key={m} type="button" disabled={past} onClick={() => setBook({ date: d, time: hhmm(m) })} aria-label={`Objednat ${czLong(d)} ${hhmm(m)}`}
                    className="block w-full border-t border-line/70 text-left hover:bg-primary-soft focus-visible:bg-primary-soft disabled:cursor-not-allowed disabled:bg-surface"
                    style={{ height: 30 * PX }} />
                ))}
                {dayItems.map((a) => {
                  const l = lay.get(a.id) ?? { lane: 0, of: 1 };
                  const top = Math.max(0, mins(a.start.slice(11)) - OPEN) * PX;
                  return (
                    <button key={a.id} type="button" onClick={() => setDetail(a)}
                      className="absolute overflow-hidden rounded-md border-l-4 border-primary bg-primary-soft px-1.5 py-0.5 text-left text-xs leading-tight shadow-sm ring-1 ring-line hover:ring-primary"
                      style={{ top, height: Math.max(a.minutes * PX - 2, 26), left: `calc(${(l.lane / l.of) * 100}% + 2px)`, width: `calc(${100 / l.of}% - 4px)` }}>
                      <span className="block truncate font-bold">{a.start.slice(11)} <PatientName id={a.patient_id} display={a.display} /></span>
                      <span className="block truncate text-muted">{a.kind_label}{a.resource ? ` · ${a.resource.replace("Ambulance ", "A")}` : ""}</span>
                      {a.confirmation && <span className={`block truncate font-semibold ${CONFIRM[a.confirmation].cls}`}>{CONFIRM[a.confirmation].short}</span>}
                    </button>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>

      <Card title="Spánková laboratoř (hospitalizace, pokoje 1 až 5)" description="Diagnostika a titrace: nástup vždy ve 13:00, pacient je na pokoji do rána.">
        <div className="grid gap-3" style={{ gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))` }}>
          {days.map((d) => {
            const nights = shown.filter((a) => a.start.slice(0, 10) === d && LAB.has(a.kind));
            return (
              <div key={d} className="rounded-md border border-line p-2">
                <p className="mb-1 text-sm font-semibold">{DAYS[(parseDay(d).getDay() + 6) % 7] ?? "Ne"} {czShort(d)}</p>
                <ul className="space-y-1">
                  {nights.map((a) => <li key={a.id}><button type="button" onClick={() => setDetail(a)} className="w-full rounded-md bg-primary-soft px-2 py-1.5 text-left text-sm hover:ring-1 hover:ring-primary"><strong>{a.resource}</strong> · <PatientName id={a.patient_id} display={a.display} /><span className="block text-muted">{a.kind_label}</span></button></li>)}
                </ul>
                {d in closed ? <p className="mt-1 text-xs font-semibold text-bad">Zavřeno</p>
                  : <Button variant="ghost" size="sm" className="mt-1" disabled={d < meta.today} onClick={() => setBook({ date: d, time: "13:00" })}>+ hospitalizace</Button>}
              </div>
            );
          })}
        </div>
      </Card>

      {bulk && <BulkCancelDialog today={meta.today} onClose={() => setBulk(false)} onDone={(m) => { setNotice(m); setBulk(false); load(); }} />}
      {book && <BookDialog meta={meta} edit={book.edit} initial={book} onClose={() => setBook(null)}
        onSaved={(a) => { setNotice(`${book.edit ? "Termín změněn" : "Pacient objednán"}: ${a.display}, ${czShort(a.start)} ${a.start.slice(11)}. ${smsNote(a.sms)} ${nisNote(a.nis)}`.trim()); setBook(null); setDetail(null); setAnchor(a.start.slice(0, 10)); load(); }} />}
      {detail && !book && <DetailDialog a={detail} onClose={() => setDetail(null)}
        onEdit={() => setBook({ edit: detail, date: detail.start.slice(0, 10) })} onCancelled={(r) => { setNotice(`Termín zrušen: ${r.display}, ${czShort(r.start)} ${r.start.slice(11)}. ${smsNote(r.sms)} ${nisNote(r.nis)}`.trim()); setDetail(null); load(); }} />}
      <PatientSearch open={find} onClose={() => setFind(false)} title="Najít pacienta v kalendáři"
        actions={(p) => <><Button size="sm" variant="secondary" onClick={() => { setFocus(p); setFind(false); }}>Termíny</Button><Button size="sm" onClick={() => { setFind(false); setBook({ date: anchor, patient: p }); }}>Objednat</Button></>} />
    </div>
  );
}
