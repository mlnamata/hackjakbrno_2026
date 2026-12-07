"use client";

// Pomůcky a komponenty (sestra i lékař): předepsání pomůcek pacientovi z katalogu s obrázky a správa katalogu.
// Nárok na komponentu počítá backend (pravidla pojišťovny); předepsat jde i bez nároku, předpis to vyznačí.
// Když předpis vyřizuje žádost pacienta z mobilní aplikace, žádost se označí „připraveno k vyzvednutí“.
import { AidRequests } from "@/components/aid-requests";
import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { ImagePlus, Minus, Package, Plus, Search, Trash2 } from "@/components/icons";
import { Button, Card, Empty, ErrorBox, PageHeader, Pill } from "@/components/ui";
import { PatientSearch, type Picked } from "@/components/patient-search";
import { ApiError, api, czDate, postJson } from "@/lib/api";
import { noteOwnAidChange } from "@/lib/aid-own-changes";

type Product = { id: string; category: string; category_label: string; name: string; manufacturer: string | null; sizes: string[];
  note: string | null; active: boolean; image_url: string | null };
type Ent = Record<string, { due: string; entitled_now: boolean }>;
type Presc = { id: number; created_at: string; items: { name: string; size: string | null; qty: number; entitled: boolean }[]; note: string | null; epoukaz?: { external_id: string } | null };
type Req = { id: number; patient_id: string; labels: string[]; note: string | null; status: string; created_at: string };
type Line = { product: Product; size: string | null; qty: number };

const CATS: [string, string][] = [["maska", "Masky"], ["filtry", "Filtry"], ["hadice", "Hadice"], ["zvlhcovac", "Zvlhčovače"], ["jine", "Ostatní"]];

/** Fotka z iPadu bývá několik MB: prohlížeč ji zmenší na nejvýš 1200 px (JPEG) ještě před nahráním. */
async function shrink(file: File): Promise<Blob> {
  try {
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, 1200 / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
    return await new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("toBlob"))), "image/jpeg", 0.85));
  } catch {
    return file; // neznámý formát: pošleme původní, backend ho zkontroluje podle obsahu
  }
}

function Thumb({ p, big = false }: { p: Product; big?: boolean }) {
  const cls = big ? "h-40" : "h-28";
  // eslint-disable-next-line @next/next/no-img-element -- obrázky z vlastního API za přihlášením, next/image je neoptimalizuje
  return p.image_url ? <img src={p.image_url} alt={p.name} width={320} height={big ? 160 : 112} loading="lazy" decoding="async" className={`${cls} w-full rounded-md bg-white object-contain`} />
    : <div className={`${cls} flex w-full items-center justify-center rounded-md bg-surface text-muted`}><Package aria-hidden="true" className="size-8" /></div>;
}

function Prescribe({ products }: { products: Product[] }) {
  const params = useSearchParams();
  const [searchOpen, setSearchOpen] = useState(false);
  const [patient, setPatient] = useState<Picked | null>(null);
  const [ent, setEnt] = useState<Ent>({});
  const [history, setHistory] = useState<Presc[]>([]);
  const [reqs, setReqs] = useState<Req[]>([]);
  const [requestId, setRequestId] = useState<number | null>(null);
  const [cart, setCart] = useState<Line[]>([]);
  const [sizes, setSizes] = useState<Record<string, string>>({});
  const [note, setNote] = useState("");
  const [cat, setCat] = useState("maska");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<Presc | null>(null);
  // kontrola smysluplnosti předpisu (docs/25): výstrahy ze serveru, každou musí personál potvrdit „Beru na vědomí“
  const [warn, setWarn] = useState<{ for: string; list: { key: string; severity: string; text: string }[] } | null>(null);
  const [acked, setAcked] = useState<Set<string>>(new Set());
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async (p: Picked) => {
    try {
      const r = await api<{ entitlements: Ent; prescriptions: Presc[] }>(`/patients/${p.id}/prescriptions`);
      setEnt(r.entitlements); setHistory(r.prescriptions);
    } catch { setEnt({}); setHistory([]); }
    api<Req[]>("/component-requests").then((all) => setReqs(all.filter((x) => x.patient_id === p.id))).catch(() => setReqs([]));
  }, []);

  // z Přehledu: /pomucky?pacient=S011&zadost=12 předvybere pacienta a žádost
  useEffect(() => {
    const pid = params.get("pacient");
    if (!pid) return;
    const p = { id: pid, display: pid };
    // eslint-disable-next-line react-hooks/set-state-in-effect -- předvýběr z adresy
    setPatient(p); setRequestId(Number(params.get("zadost")) || null);
    void load(p);
    api<{ display: string }>(`/patients/${pid}`).then((d) => setPatient({ id: pid, display: d.display })).catch(() => undefined);
  }, [params, load]);

  function pick(p: Picked) { setPatient(p); setSearchOpen(false); setCart([]); setDone(null); setRequestId(null); void load(p); }
  function add(p: Product) {
    const size = p.sizes.length ? sizes[p.id] ?? null : null;
    if (p.sizes.length && !size) { setErr(`Vyberte velikost: ${p.name}.`); return; }
    setErr(null);
    setCart((c) => { const i = c.findIndex((l) => l.product.id === p.id && l.size === size);
      return i >= 0 ? c.map((l, j) => (j === i ? { ...l, qty: Math.min(12, l.qty + 1) } : l)) : [...c, { product: p, size, qty: 1 }]; });
  }
  // výstrahy platí jen pro košík, ke kterému je server spočítal; změna košíku = nová kontrola při odeslání
  const cartKey = JSON.stringify([patient?.id, cart.map((l) => [l.product.id, l.size, l.qty])]);
  const warnings = warn && warn.for === cartKey ? warn.list : null;
  async function submit() {
    if (!patient || !cart.length) return;
    setBusy(true); setErr(null);
    noteOwnAidChange(requestId, "ready"); // předpis k žádosti ji označí „připraveno“, toast to tu nehlásí
    try {
      const res = await fetch(`/api/v1/patients/${encodeURIComponent(patient.id)}/prescriptions`, {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ items: cart.map((l) => ({ product_id: l.product.id, size: l.size, qty: l.qty })), note: note.trim() || undefined,
          request_id: requestId ?? undefined, acknowledged: [...acked] }),
      });
      const body = await res.json().catch(() => ({}));
      if (res.status === 409 && body.detail?.warnings) { setWarn({ for: cartKey, list: body.detail.warnings }); setBusy(false); return; }
      if (!res.ok) throw new ApiError(res.status, typeof body.detail === "string" ? body.detail : body.detail?.detail ?? `HTTP ${res.status}`);
      setDone(body as Presc); setCart([]); setNote(""); setRequestId(null); setWarn(null); setAcked(new Set()); void load(patient);
    } catch (e) { setErr(e instanceof ApiError ? `Předpis se nepodařil (${e.message}).` : "Předpis se nepodařil."); }
    setBusy(false);
  }
  function print(p: Presc) {
    const w = window.open("", "_blank", "width=700,height=800");
    if (!w) return;
    const rows = p.items.map((i) => `<tr><td>${i.name}</td><td>${i.size ?? ""}</td><td>${i.qty}</td><td>${i.entitled ? "nárok" : "bez nároku"}</td></tr>`).join("");
    w.document.write(`<!doctype html><html lang="cs"><head><meta charset="utf-8"><title>Předpis pomůcek</title><style>body{font-family:system-ui,sans-serif;margin:40px;color:#0e1a33}table{border-collapse:collapse;width:100%}td,th{border:1px solid #ccd;padding:8px;text-align:left}</style></head><body><h1>Předpis pomůcek</h1><p>Pacient: ${patient?.display ?? ""} · ${new Date(p.created_at).toLocaleDateString("cs-CZ")}</p><table><tr><th>Pomůcka</th><th>Velikost</th><th>Počet</th><th>Nárok</th></tr>${rows}</table>${p.note ? `<p>Poznámka: ${p.note.replace(/</g, "&lt;")}</p>` : ""}<p style="margin-top:48px">Podpis a razítko: ______________________</p></body></html>`);
    w.document.close(); w.focus(); setTimeout(() => w.print(), 300);
  }

  const shown = useMemo(() => products.filter((p) => p.active && p.category === cat), [products, cat]);
  const entLabel = (c: string) => { const e = ent[c]; return !e ? null : e.entitled_now ? "nárok ano" : `nárok od ${czDate(e.due)}`; };

  return (
    <div className="space-y-5">
      <Card title="Pacient">
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" onClick={() => setSearchOpen(true)} data-testid="aids-pick" className="inline-flex min-h-12 items-center gap-2 rounded-lg bg-primary px-5 font-semibold text-white hover:brightness-110">
            <Search aria-hidden="true" className="size-5" />{patient ? "Změnit pacienta" : "Vybrat pacienta"}
          </button>
          {patient && <strong className="text-[1.1rem]" data-testid="aids-patient">{patient.display}</strong>}
          {patient && (
            <span className="flex flex-wrap gap-1.5">
              {CATS.slice(0, 4).map(([c, l]) => entLabel(c) && <Pill key={c} tone={ent[c]?.entitled_now ? "ok" : "neutral"}>{l}: {entLabel(c)}</Pill>)}
            </span>
          )}
        </div>
        {patient && reqs.length > 0 && (
          <div className="mt-4">
            <h3 className="mb-1 text-[0.8rem] font-semibold uppercase tracking-wide text-muted">Žádosti pacienta z aplikace</h3>
            <ul className="flex flex-col gap-2">
              {reqs.map((r) => (
                <li key={r.id}>
                  <label className="flex min-h-11 flex-wrap items-center gap-3 rounded-lg border border-line px-3 py-2">
                    <input type="radio" name="req" checked={requestId === r.id} onChange={() => setRequestId(r.id)} className="size-5" />
                    <span className="font-semibold">{r.labels.join(", ")}</span>
                    <span className="text-[0.9rem] text-muted">{czDate(r.created_at)}{r.note ? ` · „${r.note}“` : ""}</span>
                  </label>
                </li>
              ))}
            </ul>
            <p className="mt-1 text-[0.85rem] text-muted">Vybraná žádost se po předepsání označí „připraveno k vyzvednutí“ a pacient to uvidí v aplikaci.</p>
          </div>
        )}
      </Card>
      <PatientSearch open={searchOpen} onClose={() => setSearchOpen(false)} title="Pomůcky: vyberte pacienta"
        actions={(p) => <Button size="sm" onClick={() => pick(p)}>Vybrat</Button>} />

      {patient && (
        <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_22rem]">
          <Card title="Katalog">
            <div role="tablist" aria-label="Kategorie" className="mb-4 flex flex-wrap gap-1 rounded-lg bg-surface p-1">
              {CATS.map(([c, l]) => (
                <button key={c} role="tab" type="button" aria-selected={cat === c} onClick={() => setCat(c)}
                  className={`min-h-10 rounded-md px-3 text-[0.92rem] font-semibold ${cat === c ? "bg-white text-primary shadow-sm" : "text-muted hover:text-foreground"}`}>{l}</button>
              ))}
            </div>
            {shown.length === 0 ? <Empty>V této kategorii zatím nic není. Přidejte výrobek v záložce Katalog.</Empty> : (
              <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" data-testid="aids-catalog">
                {shown.map((p) => (
                  <li key={p.id} className="flex flex-col gap-2 rounded-lg border border-line p-3">
                    <Thumb p={p} />
                    <div><p className="font-semibold leading-tight">{p.name}</p><p className="text-[0.85rem] text-muted">{[p.manufacturer, p.note].filter(Boolean).join(" · ") || " "}</p></div>
                    {p.sizes.length > 0 && (
                      <div role="group" aria-label={`Velikost: ${p.name}`} className="flex flex-wrap gap-1.5">
                        {p.sizes.map((s) => (
                          <button key={s} type="button" aria-pressed={sizes[p.id] === s} onClick={() => setSizes((x) => ({ ...x, [p.id]: s }))}
                            className={`min-h-10 min-w-10 rounded-md border px-2 font-semibold ${sizes[p.id] === s ? "border-primary bg-primary text-white" : "border-line"}`}>{s}</button>
                        ))}
                      </div>
                    )}
                    <Button size="sm" variant="secondary" onClick={() => add(p)}>Přidat</Button>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <aside className="space-y-5">
            <Card title="Předpis">
              {cart.length === 0 ? <Empty>Vyberte pomůcky z katalogu.</Empty> : (
                <ul className="divide-y divide-line" data-testid="aids-cart">
                  {cart.map((l, i) => (
                    <li key={`${l.product.id}-${l.size}`} className="flex items-center gap-2 py-2">
                      <span className="flex-1"><span className="font-semibold">{l.product.name}</span>{l.size && <span className="text-muted"> · {l.size}</span>}
                        {!ent[l.product.category]?.entitled_now && ent[l.product.category] && <span className="block text-[0.8rem] text-warn">bez nároku</span>}</span>
                      <button type="button" aria-label="Méně" onClick={() => setCart((c) => c.map((x, j) => (j === i ? { ...x, qty: Math.max(1, x.qty - 1) } : x)))} className="inline-flex size-9 items-center justify-center rounded-md hover:bg-surface"><Minus className="size-4" /></button>
                      <span className="w-6 text-center tabular-nums">{l.qty}</span>
                      <button type="button" aria-label="Více" onClick={() => setCart((c) => c.map((x, j) => (j === i ? { ...x, qty: Math.min(12, x.qty + 1) } : x)))} className="inline-flex size-9 items-center justify-center rounded-md hover:bg-surface"><Plus className="size-4" /></button>
                      <button type="button" aria-label="Odebrat" onClick={() => setCart((c) => c.filter((_, j) => j !== i))} className="inline-flex size-9 items-center justify-center rounded-md text-bad hover:bg-bad-soft"><Trash2 className="size-4" /></button>
                    </li>
                  ))}
                </ul>
              )}
              <label className="mt-3 flex flex-col gap-1 text-sm font-medium">Poznámka
                <textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} rows={2} className="rounded-lg border border-line p-2 text-[0.95rem] font-normal" />
              </label>
              <ErrorBox error={err} />
              {warnings && warnings.length > 0 && (
                <div className="mt-3 space-y-2" data-testid="rx-warnings">
                  <p className="text-[0.92rem] font-semibold">Kontrola předpisu: potvrďte výstrahy</p>
                  {warnings.map((w) => (
                    <label key={w.key} role="alert" className={`flex items-start gap-2 rounded-md border-l-4 px-3 py-2 text-[0.9rem] ${w.severity === "high" ? "border-l-bad bg-bad-soft" : w.severity === "medium" ? "border-l-warn bg-warn-soft" : "border-l-info bg-info-soft"}`}>
                      <input type="checkbox" className="mt-0.5 size-5 shrink-0" checked={acked.has(w.key)}
                        onChange={(e) => setAcked((a) => { const n = new Set(a); if (e.target.checked) n.add(w.key); else n.delete(w.key); return n; })} />
                      <span>{w.text} <strong className="whitespace-nowrap">Beru na vědomí</strong></span>
                    </label>
                  ))}
                </div>
              )}
              <Button className="mt-3 w-full" disabled={busy || !cart.length || (!!warnings && warnings.some((w) => !acked.has(w.key)))} onClick={submit}>
                {busy ? "Ukládám…" : warnings?.length ? "Potvrdit výstrahy a předepsat" : requestId ? "Předepsat a vyřídit žádost" : "Předepsat"}
              </Button>
              {done && (
                <div role="status" className="mt-3 rounded-lg bg-ok-soft p-3 text-[0.92rem]">
                  Předepsáno ({done.items.length} {done.items.length === 1 ? "položka" : "položky"}){done.epoukaz ? `, ePoukaz ${done.epoukaz.external_id}` : ""}.{" "}
                  <button type="button" onClick={() => print(done)} className="font-semibold text-primary underline">Vytisknout předpis</button>
                </div>
              )}
            </Card>
            <Card title="Dřívější předpisy">
              {history.length === 0 ? <Empty>Zatím žádné.</Empty> : (
                <ul className="divide-y divide-line text-[0.92rem]">
                  {history.slice(0, 6).map((h) => (
                    <li key={h.id} className="py-2"><span className="tabular-nums text-muted">{czDate(h.created_at)}</span> · {h.items.map((i) => `${i.name}${i.size ? ` (${i.size})` : ""}${i.qty > 1 ? ` ${i.qty}×` : ""}`).join(", ")}</li>
                  ))}
                </ul>
              )}
            </Card>
          </aside>
        </div>
      )}
      {!patient && <p className="text-muted">Nejdřív vyberte pacienta, nebo vyřiďte žádost pacienta níže.</p>}
      {!patient && <AidRequests />}
    </div>
  );
}

function Catalog({ products, reload }: { products: Product[]; reload: () => void }) {
  const [form, setForm] = useState({ category: "maska", name: "", manufacturer: "", sizes: "", note: "" });
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  async function create() {
    setBusy("new"); setErr(null);
    try {
      await postJson("/products", { category: form.category, name: form.name.trim(), manufacturer: form.manufacturer.trim() || undefined,
        sizes: form.sizes.split(",").map((s) => s.trim()).filter(Boolean), note: form.note.trim() || undefined });
      setForm((f) => ({ ...f, name: "", manufacturer: "", sizes: "", note: "" })); reload();
    } catch { setErr("Výrobek se nepodařilo přidat (název aspoň 2 znaky)."); }
    setBusy(null);
  }
  async function upload(p: Product, file: File | undefined) {
    if (!file) return;
    setBusy(p.id); setErr(null);
    const fd = new FormData();
    fd.append("file", await shrink(file), "foto.jpg");
    const r = await fetch(`/api/v1/products/${encodeURIComponent(p.id)}/image`, { method: "POST", body: fd }).catch(() => null);
    if (!r?.ok) setErr(r?.status === 415 ? "Obrázek musí být fotka (JPEG, PNG nebo WEBP)." : r?.status === 413 ? "Obrázek je příliš velký (max 2 MB)." : "Obrázek se nepodařilo nahrát.");
    setBusy(null); reload();
  }
  async function toggle(p: Product) {
    await fetch(`/api/v1/products/${encodeURIComponent(p.id)}`, { method: "PUT", headers: { "content-type": "application/json" },
      body: JSON.stringify({ category: p.category, name: p.name, manufacturer: p.manufacturer, sizes: p.sizes, note: p.note, active: !p.active }) }).catch(() => undefined);
    reload();
  }
  const field = "h-11 rounded-lg border border-line bg-white px-3 text-[0.95rem]";

  return (
    <div className="space-y-5">
      <Card title="Přidat výrobek" description="obrázek nahrajete u výrobku v seznamu (vyfotit ho jde rovnou tabletem)">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <select aria-label="Kategorie" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className={field}>
            {CATS.map(([c, l]) => <option key={c} value={c}>{l}</option>)}
          </select>
          <input aria-label="Název" placeholder="Název, např. Nosní maska AirFit N20" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={`${field} lg:col-span-2`} data-testid="product-name" />
          <input aria-label="Výrobce" placeholder="Výrobce" value={form.manufacturer} onChange={(e) => setForm({ ...form, manufacturer: e.target.value })} className={field} />
          <input aria-label="Velikosti" placeholder="Velikosti, např. S, M, L" value={form.sizes} onChange={(e) => setForm({ ...form, sizes: e.target.value })} className={field} />
        </div>
        <div className="mt-3 flex flex-wrap gap-3">
          <input aria-label="Poznámka" placeholder="Poznámka (nepovinné)" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} className={`${field} flex-1`} />
          <Button disabled={busy === "new" || form.name.trim().length < 2} onClick={create}>Přidat do katalogu</Button>
        </div>
        <ErrorBox error={err} />
      </Card>
      {CATS.map(([c, l]) => {
        const list = products.filter((p) => p.category === c);
        if (!list.length) return null;
        return (
          <Card key={c} title={l}>
            <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4" data-testid={`catalog-${c}`}>
              {list.map((p) => (
                <li key={p.id} className={`flex flex-col gap-2 rounded-lg border border-line p-3 ${p.active ? "" : "opacity-50"}`}>
                  <Thumb p={p} big />
                  <p className="font-semibold leading-tight">{p.name}</p>
                  <p className="text-[0.85rem] text-muted">{[p.manufacturer, p.sizes.join(" / "), p.note].filter(Boolean).join(" · ") || " "}</p>
                  <label className="inline-flex min-h-10 cursor-pointer items-center justify-center gap-2 rounded-lg border border-line text-[0.9rem] font-semibold text-primary hover:bg-primary-soft">
                    <ImagePlus aria-hidden="true" className="size-4" />{busy === p.id ? "Nahrávám…" : p.image_url ? "Změnit obrázek" : "Přidat obrázek"}
                    <input type="file" accept="image/*" capture="environment" className="sr-only" onChange={(e) => upload(p, e.target.files?.[0])} data-testid={`upload-${p.id}`} />
                  </label>
                  <button type="button" onClick={() => toggle(p)} className="min-h-9 text-[0.85rem] text-muted underline">{p.active ? "Skrýt z nabídky" : "Vrátit do nabídky"}</button>
                </li>
              ))}
            </ul>
          </Card>
        );
      })}
    </div>
  );
}

function Aids() {
  const [tab, setTab] = useState<"rx" | "catalog">("rx");
  const [products, setProducts] = useState<Product[]>([]);
  const [error, setError] = useState<string | null>(null);
  const reload = useCallback(() => { api<Product[]>("/products?include_inactive=true").then(setProducts).catch(() => setError("Katalog se nepodařilo načíst.")); }, []);
  useEffect(() => { reload(); }, [reload]);
  return (
    <div className="space-y-6">
      <PageHeader title="Pomůcky" sub="Předepsání masky, filtrů, hadice nebo zvlhčovače pacientovi a katalog s obrázky." />
      <ErrorBox error={error} />
      <div role="tablist" aria-label="Pomůcky" className="flex gap-1 border-b border-line">
        {([["rx", "Předepsat"], ["catalog", "Katalog"]] as const).map(([t, l]) => (
          <button key={t} role="tab" type="button" aria-selected={tab === t} onClick={() => setTab(t)}
            className={`min-h-11 border-b-2 px-4 font-semibold ${tab === t ? "border-primary text-primary" : "border-transparent text-muted hover:text-foreground"}`}>{l}</button>
        ))}
      </div>
      {tab === "rx" ? <Prescribe products={products} /> : <Catalog products={products} reload={reload} />}
    </div>
  );
}

export default function Page() {
  return <Suspense fallback={null}><Aids /></Suspense>;
}
