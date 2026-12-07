"use client";

// Modul ePoukaz podle AMIS*HD (docs/25 §7): vlevo browser poukazů pacienta, vpravo editor se šesti panely
// (Hlavička, Typ pomůcky, Podléhá schválení, Pacient, Vystavil, Souborové přílohy) a akcemi lékaře.
// Jeden poukaz = jeden zdravotnický prostředek. Vystavit vyžaduje potvrzení výstrah „Beru na vědomí“.
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Plus, TriangleAlert } from "@/components/icons";
import { Button, Card, ErrorBox, Loading, PageHeader, Pill } from "@/components/ui";
import { SimDot } from "@/components/sim-dot";
import { ACTION_LABEL, ERROR_CS, ITEMS, REIMBURSEMENT, TYPES, approvalTone, stateTone, type EpkDetail, type EpkDoc, type Epk } from "@/components/epoukaz-ui";
import { ApiError, api, czDate, postJson } from "@/lib/api";
import { PatientName } from "@/lib/patient-names";

type Warning = { key: string; severity: "high" | "medium" | "low"; text: string };
type Draft = { doc: EpkDoc; patient: { id: string; display: string; phone_masked: string | null; has_consent: boolean; insurer: string; rc: string };
  last: { date: string; size: string | null; number: string | null } | null };

const field = "h-11 w-full rounded-md border border-line bg-surface px-3 text-[0.95rem] focus:border-primary focus:bg-white focus:outline-none disabled:opacity-70";
const area = "w-full rounded-md border border-line bg-surface p-3 text-[0.95rem] focus:border-primary focus:bg-white focus:outline-none disabled:opacity-70";

function Panel({ title, children, hint }: { title: string; children: ReactNode; hint?: ReactNode }) {
  return (
    <section className="rounded-xl border border-line bg-white p-4" aria-label={title}>
      <h3 className="mb-3 text-[1.05rem] font-bold">{title}</h3>
      {hint && <p className="mb-3 text-sm text-muted">{hint}</p>}
      <div className="space-y-3">{children}</div>
    </section>
  );
}
function Lab({ label, req, children }: { label: string; req?: boolean; children: ReactNode }) {
  return <label className="block text-sm font-semibold">{label}{req && <span className="text-bad" aria-hidden="true"> *</span>}<div className="mt-1 font-normal">{children}</div></label>;
}

export function EpoukazModule({ patientId }: { patientId: string }) {
  const params = useSearchParams();
  const [rows, setRows] = useState<Epk[] | null>(null);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [types, setTypes] = useState<string[]>([]);
  const [epk, setEpk] = useState<EpkDetail | null>(null);
  const [doc, setDoc] = useState<EpkDoc | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [warnings, setWarnings] = useState<Warning[] | null>(null);
  const [acked, setAcked] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [me, setMe] = useState("personál");

  const load = useCallback(() => {
    const q = new URLSearchParams({ patient_id: patientId, ...(from && { from }), ...(to && { to }), ...(types.length && { types: types.join(",") }) });
    api<Epk[]>(`/epoukaz?${q}`).then(setRows).catch((e: Error) => setError(e.message));
  }, [patientId, from, to, types]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { fetch("/api/auth/me", { cache: "no-store" }).then((r) => r.json()).then((m) => m.label && setMe(m.label)).catch(() => {}); }, []);

  const open = useCallback(async (id: number) => {
    setError(null); setErrors([]); setWarnings(null); setAcked(new Set()); setNotice(null);
    try {
      const d = await api<EpkDetail>(`/epoukaz/${id}?open=true`);
      setEpk(d); setDoc(d.doc); setDraft(null);
    } catch (e) { setError((e as Error).message); }
  }, []);

  const startNew = useCallback(async (code: string) => {
    setError(null); setErrors([]); setWarnings(null); setAcked(new Set()); setNotice(null); setEpk(null);
    try {
      const d = await api<Draft>(`/patients/${patientId}/epoukaz-draft?code=${code}`);
      setDraft(d); setDoc(d.doc);
    } catch (e) { setError((e as Error).message); }
  }, [patientId]);

  useEffect(() => {  // proklik z jiných stránek: ?id=12 otevře poukaz, ?novy=maska založí nový
    const id = Number(params.get("id")), novy = params.get("novy");
    void Promise.resolve().then(() => { if (id) return open(id); if (novy) return startNew(novy); });
  }, [params, open, startNew]);

  const editable = !epk || epk.state === "rozpracovany";
  const set = (patch: Partial<EpkDoc>) => setDoc((d) => (d ? { ...d, ...patch } : d));
  const setItem = (patch: Partial<EpkDoc["item"]>) => setDoc((d) => (d ? { ...d, item: { ...d.item, ...patch } } : d));

  function fail(e: unknown) {
    if (e instanceof ApiError) {
      const data = e.data as { errors?: string[]; warnings?: Warning[] } | undefined;
      if (data?.errors) { setErrors(data.errors); return; }
      if (e.status === 409 && data?.warnings) { setWarnings(data.warnings); setError("Nejdřív potvrďte všechny výstrahy („Beru na vědomí“)."); return; }
      setError(ERROR_CS[e.message] ?? (e.status === 503 ? "Odeslání poukazu do centrálního úložiště (SÚKL) zatím není zapnuté, poukaz nebyl vystaven." : e.message));
    } else setError((e as Error).message);
  }

  async function save(): Promise<EpkDetail | null> {
    if (!doc) return null;
    setError(null); setErrors([]);
    try {
      const body = { patient_id: patientId, doc: { ...doc, issuer: { ...doc.issuer, name: doc.issuer.name || me } }, signed_by: me };
      const r = epk ? await postJson<EpkDetail>(`/epoukaz/${epk.id}`, body, "PUT") : await postJson<EpkDetail>("/epoukaz", body);
      setEpk(r); setDoc(r.doc); setDraft(null); load();
      return r;
    } catch (e) { fail(e); return null; }
  }
  async function onSave() { setBusy(true); const r = await save(); if (r) setNotice("Poukaz je uložen ve stavu Rozpracovaný."); setBusy(false); }
  async function onIssue() {
    setBusy(true);
    const r = await save();
    if (r) {
      try {
        const v = await postJson<EpkDetail & { sms?: { status: string }; provider: string }>(`/epoukaz/${r.id}/vystavit`, { acknowledged: [...acked], signed_by: me });
        setEpk(v); setDoc(v.doc); setWarnings(null); load();
        setNotice(`Poukaz vystaven, číslo ${v.number}. ${v.sms?.status === "delivered" ? "SMS pacientovi odeslána." : ""}`.trim());
      } catch (e) { fail(e); }
    }
    setBusy(false);
  }
  async function act(action: string) {
    if (!epk) return;
    setBusy(true); setError(null);
    try {
      const v = await postJson<EpkDetail>(`/epoukaz/${epk.id}/akce`, { action, signed_by: me });
      setEpk(v); setDoc(v.doc); load(); setNotice(`${ACTION_LABEL[action]}: hotovo.`);
    } catch (e) { fail(e); }
    setBusy(false);
  }
  async function simulate(actor: string, event: string) {
    if (!epk) return;
    setBusy(true); setError(null);
    try {
      await postJson(`/sim/epoukaz/${epk.id}/event`, { actor, event });
      await postJson("/epoukaz/nacist-zmeny", {});
      await open(epk.id);
      load();
    } catch (e) { fail(e); }
    setBusy(false);
  }

  const toggleType = (t: string) => setTypes((a) => (a.includes(t) ? a.filter((x) => x !== t) : [...a, t]));

  return (
    <div className="space-y-5">
      <PageHeader title="ePoukaz" sub={<>Pacient <PatientName id={patientId} /> ({patientId}). Jeden poukaz = jeden zdravotnický prostředek, stejně jako v AMIS*HD.</>}
        actions={<Button onClick={() => startNew("maska")}><Plus className="size-4" aria-hidden="true" />Nový</Button>} />
      <ErrorBox error={error} />
      {notice && <p role="status" className="rounded-md border border-line bg-primary-soft p-3">{notice}</p>}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <Card title="Browser poukazů" description="Vystavené poukazy pacienta od nejnovějšího.">
          <div className="mb-3 flex flex-wrap items-end gap-2">
            <label className="text-sm font-semibold">Datum od<input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={`${field} mt-1 font-normal`} /></label>
            <label className="text-sm font-semibold">Datum do<input type="date" value={to} onChange={(e) => setTo(e.target.value)} className={`${field} mt-1 font-normal`} /></label>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Typ ePoukazu">
              {Object.entries(TYPES).map(([k, l]) => (
                <button key={k} type="button" aria-pressed={types.includes(k)} onClick={() => toggleType(k)}
                  className={`min-h-10 rounded-md border px-3 text-sm ${types.includes(k) ? "border-primary bg-primary text-white" : "border-line bg-white"}`}>{l}</button>
              ))}
            </div>
          </div>
          {rows === null ? <Loading /> : rows.length === 0 ? <p className="text-muted">Pacient zatím nemá žádný ePoukaz.</p> : (
            <div className="overflow-x-auto"><table className="w-full text-[0.92rem]" data-testid="epk-browser">
              <thead><tr className="border-b border-line text-left text-muted"><th className="py-2 pr-2">ID</th><th className="pr-2">Číslo</th><th className="pr-2">Prostředek</th><th className="pr-2">Stav poukazu</th><th className="pr-2">Stav schválení</th><th>Podáno</th></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className={`cursor-pointer border-b border-line hover:bg-primary-soft ${epk?.id === r.id ? "bg-primary-soft" : ""}`}
                    onClick={() => open(r.id)} tabIndex={0} onKeyDown={(e) => { if (e.key === "Enter") void open(r.id); }} aria-label={`Otevřít poukaz ${r.id}`}>
                    <td className="py-2 pr-2 tabular-nums">{r.id}</td><td className="pr-2 tabular-nums">{r.number ?? "–"}</td><td className="pr-2">{r.item}</td>
                    <td className="pr-2"><Pill tone={stateTone(r.state)}>{r.state_label}</Pill></td>
                    <td className="pr-2">{r.approval_label ? <Pill tone={approvalTone(r.approval)}>{r.approval_label}</Pill> : "–"}</td>
                    <td className="tabular-nums">{czDate(r.issued_at ?? r.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table></div>
          )}
        </Card>

        <div>
          {!doc ? <Card><p className="text-muted">Vyberte poukaz v seznamu, nebo založte nový tlačítkem <strong>Nový</strong>. Nový poukaz se předvyplní z dat pacienta a z jeho minulých objednávek.</p></Card> : (
            <div className="space-y-4">
              <div className="sticky top-0 z-10 flex flex-wrap items-center gap-2 rounded-xl border border-line bg-white/95 p-3 backdrop-blur">
                <div className="mr-auto text-sm"><span className="text-muted">STAV EPOUKAZU </span><strong>{epk?.state_label ?? "neuvedeno"}</strong>
                  <span className="ml-3 text-muted">STAV SCHVÁLENÍ </span><strong>{epk?.approval_label ?? "neuvedeno"}</strong></div>
                {editable && <>
                  <Button variant="secondary" onClick={onSave} disabled={busy}>Uložit</Button>
                  <Button onClick={onIssue} disabled={busy}>Uložit a vystavit</Button>
                </>}
                {epk?.actions.filter((a) => a in ACTION_LABEL).map((a) => (
                  <Button key={a} variant={a === "storno" || a === "zamitnuto_zp" ? "danger" : "secondary"} onClick={() => act(a)} disabled={busy}>{ACTION_LABEL[a]}</Button>
                ))}
              </div>

              {errors.length > 0 && (
                <div role="alert" className="rounded-md border border-red-200 bg-bad-soft p-3">
                  <p className="flex items-center gap-2 font-bold"><TriangleAlert className="size-5" aria-hidden="true" />Formulář obsahuje tyto chyby</p>
                  <ul className="mt-1 list-disc pl-6">{errors.map((x) => <li key={x}>{x}</li>)}</ul>
                </div>
              )}
              {warnings && warnings.length > 0 && (
                <div className="space-y-2" data-testid="epk-warnings">
                  {warnings.map((w) => (
                    <div key={w.key} role="alert" className="flex flex-wrap items-center gap-3 rounded-md border-l-4 border-l-warn bg-warn-soft px-4 py-3">
                      <p className="min-w-60 flex-1">{w.text}</p>
                      <label className="flex min-h-11 items-center gap-2 rounded-md bg-white px-3 font-semibold ring-1 ring-inset ring-line">
                        <input type="checkbox" className="size-5" checked={acked.has(w.key)} data-testid={`epk-ack-${w.key}`}
                          onChange={(e) => setAcked((a) => { const n = new Set(a); if (e.target.checked) n.add(w.key); else n.delete(w.key); return n; })} />Beru na vědomí
                      </label>
                    </div>
                  ))}
                  <p className="text-sm text-muted">Po potvrzení všech výstrah stiskněte znovu „Uložit a vystavit“.</p>
                </div>
              )}

              <fieldset disabled={!editable || busy} className="space-y-4 disabled:opacity-100">
                <Panel title="Hlavička poukazu">
                  <Lab label="Číslo poukazu"><input value={epk?.number ?? ""} readOnly placeholder="přidělí se při vystavení" className={field} /></Lab>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Lab label="Datum vystavení" req><input type="date" value={doc.issued_on} onChange={(e) => set({ issued_on: e.target.value })} className={field} /></Lab>
                    <Lab label="Platnost do" req><input type="date" value={doc.valid_until} onChange={(e) => set({ valid_until: e.target.value })} className={field} /></Lab>
                  </div>
                  <p className="text-sm text-muted">Platnost je obvykle 30 dnů jako u listinného poukazu, ve výjimečných případech až 1 rok.</p>
                  <Lab label="Poznámka"><textarea rows={2} value={doc.note ?? ""} onChange={(e) => set({ note: e.target.value })} className={area} /></Lab>
                </Panel>

                <Panel title="Typ pomůcky" hint={draft?.last ? `Naposledy objednáno ${czDate(draft.last.date)}${draft.last.size ? `, velikost ${draft.last.size}` : ""}${draft.last.number ? `, ePoukaz ${draft.last.number}` : ""}. Velikost je převzatá z minulé objednávky.` : undefined}>
                  <Lab label="Typ pomůcky" req>
                    <select value={doc.type} onChange={(e) => set({ type: e.target.value })} className={field}>
                      {Object.entries(TYPES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                    </select>
                  </Lab>
                  <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
                    <Lab label="Dočasnost">
                      <select value={doc.temporary ? "docasna" : "trvala"} onChange={(e) => set({ temporary: e.target.value === "docasna" })} className={field}>
                        <option value="trvala">Trvalá (do trvalého užívání)</option><option value="docasna">Dočasná (zapůjčená na omezenou dobu)</option>
                      </select>
                    </Lab>
                    <label className="flex min-h-11 items-end gap-2 pb-2"><input type="checkbox" className="size-5" checked={doc.do_not_substitute} onChange={(e) => set({ do_not_substitute: e.target.checked })} />Nezaměňovat</label>
                  </div>
                  {doc.temporary && <Lab label="Počet měsíců dočasnosti"><input type="number" min={1} value={doc.months_temporary ?? ""} onChange={(e) => set({ months_temporary: Number(e.target.value) || null })} className={field} /></Lab>}
                  <h4 className="pt-1 text-sm font-bold">Zdravotnický prostředek</h4>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Lab label="Položka" req>
                      <select data-testid="epk-item" value={doc.item.code ?? ""} onChange={(e) => (draft || !epk) ? void startNew(e.target.value) : setItem({ code: e.target.value })} className={field}>
                        {ITEMS.map((i) => <option key={i.code} value={i.code}>{i.label}</option>)}
                      </select>
                    </Lab>
                    <Lab label="Kód ZP (SÚKL)"><input value={doc.item.kod_szp ?? ""} onChange={(e) => setItem({ kod_szp: e.target.value || null })} placeholder="doplní číselník ZP" className={field} /></Lab>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-4">
                    <div className="sm:col-span-2"><Lab label="Název" req><input value={doc.item.name ?? ""} onChange={(e) => setItem({ name: e.target.value })} className={field} /></Lab></div>
                    <Lab label="Množství" req><input type="number" min={1} value={doc.item.qty} onChange={(e) => setItem({ qty: Number(e.target.value) || 0 })} className={field} /></Lab>
                    <Lab label="MJ"><input value={doc.item.unit} onChange={(e) => setItem({ unit: e.target.value })} className={field} /></Lab>
                  </div>
                  {doc.item.code === "maska" && (
                    <Lab label="Velikost masky">
                      <select data-testid="epk-size" value={doc.item.size ?? ""} onChange={(e) => setItem({ size: e.target.value || null })} className={field}>
                        <option value="">neuvedeno</option>{["XS", "S", "M", "L", "XL"].map((s) => <option key={s}>{s}</option>)}
                      </select>
                    </Lab>
                  )}
                  <Lab label="Úhrada" req>
                    <select value={doc.reimbursement} onChange={(e) => set({ reimbursement: e.target.value })} className={field}>
                      {Object.entries(REIMBURSEMENT).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                    </select>
                  </Lab>
                  <p className="text-sm text-muted">Maximální úhradu, konečnou cenu a doplatek doplní až napojení na číselník zdravotnických prostředků (SÚKL), které připravujeme{doc.max_price !== null ? `: ${doc.max_price} Kč` : "."}</p>
                </Panel>

                <Panel title="Údaje pro zdravotní pojišťovnu" hint="Podléhá-li poukaz schválení, předá se pojišťovně ke schválení. Pak jsou povinné specifikace a zdůvodnění.">
                  <div className="flex flex-wrap gap-x-6 gap-y-2">
                    <label className="flex min-h-11 items-center gap-2"><input type="checkbox" className="size-5" data-testid="epk-needs-approval" checked={doc.needs_approval} onChange={(e) => set({ needs_approval: e.target.checked })} />Podléhá schválení</label>
                    <label className="flex min-h-11 items-center gap-2"><input type="checkbox" className="size-5" checked={doc.needs_dispensary_documents} onChange={(e) => set({ needs_dispensary_documents: e.target.checked })} />Vyžaduje podklady výdejny</label>
                  </div>
                  <Lab label="Specifikace požadavku" req={doc.needs_approval}><textarea rows={2} value={doc.request_spec ?? ""} onChange={(e) => set({ request_spec: e.target.value })} className={area} /></Lab>
                  <Lab label="Zdůvodnění" req={doc.needs_approval}><textarea rows={4} value={doc.justification ?? ""} onChange={(e) => set({ justification: e.target.value })} className={area} data-testid="epk-justification" /></Lab>
                  <Lab label="Stanovisko revizního lékaře"><textarea rows={2} value={doc.reviewer_opinion ?? ""} onChange={(e) => set({ reviewer_opinion: e.target.value })} className={area} /></Lab>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Lab label="Číslo žádanky PZS"><input value={doc.requisition_no ?? ""} onChange={(e) => set({ requisition_no: e.target.value })} className={field} /></Lab>
                    <Lab label="Číslo schválení"><input value={doc.approval_no ?? ""} onChange={(e) => set({ approval_no: e.target.value })} className={field} /></Lab>
                    <Lab label="Datum signálního kódu"><input type="date" value={doc.signal_code_date ?? ""} onChange={(e) => set({ signal_code_date: e.target.value || null })} className={field} /></Lab>
                    <Lab label="Evidenční číslo zdravotnického prostředku"><input value={doc.device_reg_no ?? ""} onChange={(e) => set({ device_reg_no: e.target.value })} className={field} /></Lab>
                  </div>
                </Panel>

                <Panel title="Pacient" hint="Jméno, rodné číslo a pojišťovnu doplní konektor z nemocničního systému při vystavení. ClinicFlow je neukládá, zná jen pseudonym.">
                  <dl className="grid grid-cols-[8rem_1fr] gap-y-1">
                    <dt className="text-muted">Pacient</dt><dd className="font-semibold">{epk?.patient_display ?? draft?.patient.display ?? patientId}</dd>
                    <dt className="text-muted">Rodné číslo</dt><dd>{draft?.patient.rc ?? "doplní konektor z NIS"}</dd>
                    <dt className="text-muted">Telefon</dt><dd>{draft?.patient.phone_masked ?? "není uložen se souhlasem"}</dd>
                    <dt className="text-muted">Pojišťovna</dt><dd>{draft?.patient.insurer ?? "doplní konektor z NIS"}</dd>
                  </dl>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Lab label="Notifikace">
                      <select data-testid="epk-notify" value={doc.patient.notify ?? ""} onChange={(e) => set({ patient: { ...doc.patient, notify: e.target.value || null } })} className={field}>
                        <option value="">bez notifikace</option><option value="SMS">SMS</option><option value="EMAIL" disabled>E-mail (připravujeme)</option>
                      </select>
                    </Lab>
                    <Lab label="Druh pojištění">
                      <select value={doc.patient.insurance_type ?? ""} onChange={(e) => set({ patient: { ...doc.patient, insurance_type: e.target.value || null } })} className={field}>
                        <option value="">nezadáno</option><option>Veřejné</option><option>Komerční</option>
                      </select>
                    </Lab>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-[10rem_1fr]">
                    <Lab label="Diagnóza (kód)" req><input data-testid="epk-dg" value={doc.diagnosis.code ?? ""} onChange={(e) => set({ diagnosis: { ...doc.diagnosis, code: e.target.value || null } })} className={field} /></Lab>
                    <Lab label="Název diagnózy"><input value={doc.diagnosis.name ?? ""} onChange={(e) => set({ diagnosis: { ...doc.diagnosis, name: e.target.value || null } })} className={field} /></Lab>
                  </div>
                </Panel>

                <Panel title="Vystavil">
                  <Lab label="Jméno uživatele"><input value={doc.issuer.name ?? me} onChange={(e) => set({ issuer: { ...doc.issuer, name: e.target.value } })} className={field} /></Lab>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Lab label="Odbornost"><input value={doc.issuer.specialty ?? ""} onChange={(e) => set({ issuer: { ...doc.issuer, specialty: e.target.value } })} className={field} /></Lab>
                    <Lab label="Pracoviště"><input value={doc.issuer.workplace ?? ""} onChange={(e) => set({ issuer: { ...doc.issuer, workplace: e.target.value } })} className={field} /></Lab>
                  </div>
                </Panel>

                <Panel title="Blokace výdejny">
                  <label className="flex min-h-11 items-center gap-2"><input type="checkbox" className="size-5" checked={doc.block_dispensary} onChange={(e) => set({ block_dispensary: e.target.checked })} />Pacient se vzdává práva na výběr výdejny</label>
                </Panel>
              </fieldset>

              <Panel title="Souborové přílohy" hint="Nahrávání příloh (např. cenové kalkulace) do centrálního úložiště CÚeP připravujeme.">
                <p className="text-muted">Nejsou vloženy žádné dokumenty.</p>
              </Panel>

              {epk && epk.sim_events.length > 0 && (
                <Card title="Výdejna a pojišťovna" description="Ve skutečném provozu se ozývají z centrálního úložiště. Tady jejich krok vyvoláte tlačítkem, změny se rovnou načtou.">
                  <SimDot />
                  <div className="flex flex-wrap gap-2" data-testid="epk-sim">
                    {epk.sim_events.map((s) => <Button key={s.event} variant="secondary" size="sm" disabled={busy} onClick={() => simulate(s.actor, s.event)}>{s.label}</Button>)}
                  </div>
                </Card>
              )}

              {epk && (
                <Card title="Historie poukazu">
                  <ol className="space-y-1 text-[0.92rem]">
                    {epk.history.map((h, i) => <li key={i}><span className="tabular-nums text-muted">{czDate(h.at)} {h.at.slice(11, 16)}</span> · <strong>{h.by}</strong>: {h.text}{h.pending ? " (čeká na Načíst změny)" : ""}{h.rejected ? ` (nepřijato: ${h.rejected})` : ""}</li>)}
                  </ol>
                </Card>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
