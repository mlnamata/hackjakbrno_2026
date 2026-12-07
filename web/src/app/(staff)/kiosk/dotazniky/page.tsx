"use client";

// Úprava variant dotazníku pro tablet: předvolby jsou jen ke čtení, z nich se dělají kopie.
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "@/components/icons";
import { Button, Card, ErrorBox, Loading, PageHeader, Pill } from "@/components/ui";
import { api, postJson } from "@/lib/api";

type QType = "yesno" | "choice" | "scale" | "number" | "text";
type Question = { linkId?: string; text: string; type: QType; options: string[]; required: boolean };
type Template = { id: string; name: string; description: string; ess: boolean; body: boolean; builtin: boolean; questions: Question[] };
type Draft = Omit<Template, "id"> & { id: string | null };

const TYPES: [QType, string][] = [["yesno", "Ano / ne"], ["choice", "Výběr z možností"], ["scale", "Škála 0–10"], ["number", "Číslo"], ["text", "Volný text"]];
const field = "h-11 w-full rounded-md border border-line bg-white px-3 text-[16px] disabled:opacity-60";
const NEW: Draft = { id: null, name: "Nový dotazník", description: "", ess: true, body: false, builtin: false, questions: [] };

const plural = (n: number) => `${n} ${n === 1 ? "otázka" : n >= 2 && n <= 4 ? "otázky" : "otázek"}`;
const summary = (t: Pick<Template, "ess" | "body" | "questions">) =>
  [t.ess && "ESS", t.body && "tělesné míry", plural(t.questions.length)].filter(Boolean).join(" · ");

export default function Page() {
  const [list, setList] = useState<Template[] | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const r = await api<Template[]>("/questionnaires");
    setList(r);
    return r;
  }, []);
  useEffect(() => {
    void Promise.resolve().then(load).then((r) => setDraft((d) => d ?? r[0] ?? null)).catch((e: Error) => setError(e.message));
  }, [load]);

  const pick = (t: Template) => { setDraft({ ...t, questions: t.questions.map((q) => ({ ...q })) }); setNotice(null); setError(null); };
  const patch = (p: Partial<Draft>) => setDraft((d) => (d ? { ...d, ...p } : d));
  const setQ = (i: number, p: Partial<Question>) => patch({ questions: draft!.questions.map((q, j) => (j === i ? { ...q, ...p } : q)) });
  const move = (i: number, d: number) => {
    const qs = [...draft!.questions];
    [qs[i], qs[i + d]] = [qs[i + d], qs[i]];
    patch({ questions: qs });
  };

  async function run(fn: () => Promise<void>) {
    setBusy(true); setNotice(null); setError(null);
    try { await fn(); } catch (e) { setError((e as Error).message); }
    setBusy(false);
  }
  const payload = (d: Draft, name = d.name) => ({
    name, description: d.description, ess: d.ess, body: d.body,
    questions: d.questions.map((q) => ({ ...q, options: q.type === "choice" ? q.options.map((o) => o.trim()).filter(Boolean) : [] })),
  });
  const saved = async (t: Template, msg: string) => { await load(); pick(t); setNotice(msg); };
  const save = () => run(async () => {
    const d = draft!;
    await saved(d.id ? await postJson<Template>(`/questionnaires/${d.id}`, payload(d), "PUT") : await postJson<Template>("/questionnaires", payload(d)), "Uloženo.");
  });
  const copy = () => run(async () => {
    const d = draft!;
    await saved(await postJson<Template>("/questionnaires", payload(d, `${d.name} (kopie)`)), "Kopie vytvořena.");
  });
  const remove = () => {
    if (!window.confirm(`Opravdu smazat dotazník „${draft!.name}“?`)) return;
    void run(async () => {
      await api(`/questionnaires/${draft!.id}`, { method: "DELETE" });
      const r = await load();
      if (r[0]) pick(r[0]);
      setNotice("Smazáno.");
    });
  };

  return (
    <div className="space-y-5">
      <PageHeader title="Úprava dotazníků" sub="Varianty dotazníku pro tablet. Předvolby nejde měnit, vytvořte z nich kopii a upravte ji."
        actions={<>
          <Link href="/kiosk" className="inline-flex min-h-11 items-center rounded-md px-4 font-semibold text-primary hover:bg-primary-soft">Zpět na dotazník pro pacienta</Link>
          <Button onClick={() => { setDraft({ ...NEW }); setNotice(null); }}><Plus className="size-4" aria-hidden="true" />Nový dotazník</Button>
        </>} />
      <ErrorBox error={error} />
      {notice && <p role="status" className="rounded-md border border-line bg-primary-soft p-3">{notice}</p>}
      {!list ? <Loading /> : (
        <div className="grid gap-5 lg:grid-cols-3">
          <Card title="Dotazníky" className="lg:col-span-1">
            <ul className="space-y-2">
              {list.map((t) => (
                <li key={t.id}>
                  <button type="button" data-testid="qtpl-item" aria-pressed={draft?.id === t.id} onClick={() => pick(t)}
                    className="min-h-11 w-full rounded-md border border-line p-3 text-left hover:bg-primary-soft aria-pressed:border-primary aria-pressed:bg-primary-soft">
                    <span className="flex flex-wrap items-center gap-2 font-semibold">{t.name}{t.builtin && <Pill>předvolba</Pill>}</span>
                    <span className="block text-[0.9rem] text-muted">{summary(t)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </Card>
          {draft && (
            <Card title={draft.id ? "Úprava dotazníku" : "Nový dotazník"} className="lg:col-span-2">
              <fieldset disabled={draft.builtin || busy} className="space-y-4">
                <label className="block text-sm font-semibold">Název
                  <input data-testid="qtpl-name" maxLength={80} value={draft.name} onChange={(e) => patch({ name: e.target.value })} className={`${field} mt-1 font-normal`} />
                </label>
                <label className="block text-sm font-semibold">Popis
                  <textarea maxLength={300} rows={2} value={draft.description} onChange={(e) => patch({ description: e.target.value })} className={`${field} mt-1 h-auto py-2 font-normal`} />
                </label>
                <label className="flex min-h-11 items-start gap-3">
                  <input type="checkbox" checked={draft.ess} onChange={(e) => patch({ ess: e.target.checked })} className="mt-1 size-5" />
                  <span><span className="font-semibold">Epworthská škála spavosti (8 otázek, skóre spočítá systém)</span><span className="block text-[0.9rem] text-muted">Validovaný dotazník, jednotlivé otázky nejde měnit.</span></span>
                </label>
                <label className="flex min-h-11 items-center gap-3">
                  <input type="checkbox" checked={draft.body} onChange={(e) => patch({ body: e.target.checked })} className="size-5" />
                  <span className="font-semibold">Výška, váha, obvody, krevní tlak a tep</span>
                </label>
                <h3 className="font-semibold">Vlastní otázky</h3>
                <ol className="space-y-3">
                  {draft.questions.map((q, i) => (
                    <li key={i} data-testid="qtpl-q" className="space-y-2 rounded-md border border-line p-3">
                      <div className="flex gap-2">
                        <input aria-label={`Text otázky ${i + 1}`} maxLength={300} value={q.text} onChange={(e) => setQ(i, { text: e.target.value })} className={field} />
                        <Button variant="ghost" size="sm" disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp className="size-4" aria-label="Posunout nahoru" /></Button>
                        <Button variant="ghost" size="sm" disabled={i === draft.questions.length - 1} onClick={() => move(i, 1)}><ArrowDown className="size-4" aria-label="Posunout dolů" /></Button>
                        <Button variant="ghost" size="sm" onClick={() => patch({ questions: draft.questions.filter((_, j) => j !== i) })}><Trash2 className="size-4" aria-label={`Odebrat otázku ${i + 1}`} /></Button>
                      </div>
                      <div className="flex flex-wrap items-center gap-3">
                        <select aria-label={`Typ otázky ${i + 1}`} value={q.type} onChange={(e) => setQ(i, { type: e.target.value as QType })} className={`${field} w-auto`}>
                          {TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                        </select>
                        <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={q.required} onChange={(e) => setQ(i, { required: e.target.checked })} className="size-5" />Povinná</label>
                      </div>
                      {q.type === "choice" && (
                        <label className="block text-sm font-semibold">Možnosti (každá na nový řádek)
                          <textarea rows={3} value={q.options.join("\n")} onChange={(e) => setQ(i, { options: e.target.value.split("\n") })} className={`${field} mt-1 h-auto py-2 font-normal`} />
                        </label>
                      )}
                    </li>
                  ))}
                </ol>
                {draft.questions.length < 30 && (
                  <Button variant="secondary" size="sm" onClick={() => patch({ questions: [...draft.questions, { text: "", type: "yesno", options: [], required: false }] })}>
                    <span data-testid="qtpl-add" className="inline-flex items-center gap-2"><Plus className="size-4" aria-hidden="true" />Přidat otázku</span>
                  </Button>
                )}
              </fieldset>
              <p className="mt-4 text-[0.9rem] text-muted">
                Na tabletu: {[draft.ess && "ESS (8 otázek)", draft.questions.length > 0 && `${draft.questions.length} vlastních otázek`, draft.body && "tělesné míry", "kontrola a odeslání"].filter(Boolean).join(" → ")}
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                {draft.builtin ? (
                  <Button onClick={copy} disabled={busy}><span data-testid="qtpl-copy">Vytvořit kopii a upravit</span></Button>
                ) : (
                  <>
                    <Button onClick={save} disabled={busy}><span data-testid="qtpl-save">Uložit</span></Button>
                    {draft.id && <Button variant="secondary" onClick={copy} disabled={busy}><span data-testid="qtpl-copy">Vytvořit kopii</span></Button>}
                    {draft.id && <Button variant="danger" onClick={remove} disabled={busy}>Smazat</Button>}
                  </>
                )}
              </div>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}
