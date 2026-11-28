"use client";

// Výběr tabletu pro personál: tablety v režimu tablet (/tablet) se objeví samy, jedním klikem se na vybraném otevře dotazník.
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button, Card, StatusDot } from "@/components/ui";
import { api, postJson } from "@/lib/api";

type Tablet = { id: string; name: string; online: boolean; waiting: boolean;
  // stav v reálném čase (#65): odesláno → pacient vyplňuje → hotovo, případně zrušeno personálem
  state?: "sent" | "filling" | "done" | "cancelled" | null; state_at?: string | null; patient_display?: string | null; ess_total?: number | null };
const STATE: Record<string, { text: string; tone: "info" | "warn" | "ok" | "neutral" }> = {
  sent: { text: "odesláno, čeká na převzetí", tone: "info" }, filling: { text: "pacient vyplňuje", tone: "warn" },
  done: { text: "hotovo", tone: "ok" }, cancelled: { text: "zrušeno", tone: "neutral" },
};
const hhmm = (iso?: string | null) => (iso ? new Date(iso).toLocaleTimeString("cs-CZ", { hour: "2-digit", minute: "2-digit" }) : "");

export function TabletPicker({ patientId, patientLabel, questionnaire }: { patientId: string; patientLabel: string; questionnaire?: string }) {
  const [tablets, setTablets] = useState<Tablet[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [isDoctor, setIsDoctor] = useState(true); // tablet nastavuje lékař v Nastavení; sestra a porota Nastavení nemají (docs/24 §8)
  useEffect(() => {
    fetch("/api/auth/me", { cache: "no-store" }).then((r) => r.json()).then((m) => setIsDoctor(m.role === "doctor" || m.role === "admin" || m.auth === "off")).catch(() => {});
  }, []);
  const opening = useRef<{ id: string; name: string } | null>(null); // tablet, který si dotazník ještě nepřevzal

  const load = useCallback(() => api<Tablet[]>("/kiosk/tablets").then((list) => {
    setTablets(list);
    const o = opening.current;
    if (o && !list.find((t) => t.id === o.id)?.waiting) { // tablet si dotazník převzal: zpráva se zkrátí a po chvíli zmizí
      opening.current = null;
      setMsg({ ok: true, text: `Dotazník je otevřený na tabletu ${o.name}.` });
      setTimeout(() => setMsg((m) => (m?.text.startsWith("Dotazník je otevřený") ? null : m)), 5000);
    }
  }).catch(() => setTablets((t) => t ?? [])), []);
  useEffect(() => {
    load();
    const t = setInterval(load, 3000);
    return () => clearInterval(t);
  }, [load]);

  async function open(t: Tablet, pid: string, label: string) {
    setBusy(t.id); setMsg(null);
    try {
      await postJson(`/kiosk/tablets/${encodeURIComponent(t.id)}/open`, { patient_id: pid, ...(questionnaire && { questionnaire }) });
      opening.current = { id: t.id, name: t.name };
      setMsg({ ok: true, text: `Dotazník (${label}) se otevírá na tabletu ${t.name}…` });
    } catch (e) {
      const offline = e instanceof Error && e.message.includes("tablet_offline");
      setMsg({ ok: false, text: offline ? `Tablet ${t.name} je nedostupný, zkontrolujte, že je zapnutý v režimu tablet.` : "Dotazník se nepodařilo odeslat, zkuste to znovu." });
    }
    setBusy(null); load();
  }

  async function cancel(t: Tablet) {
    if (!window.confirm(`Zrušit dotazník na tabletu ${t.name}${t.patient_display ? ` (${t.patient_display})` : ""}? Odpovědi z něj už nepůjde odeslat.`)) return;
    setBusy(t.id);
    try {
      await fetch(`/api/v1/kiosk/tablets/${encodeURIComponent(t.id)}/session`, { method: "DELETE" }).then((r) => { if (!r.ok) throw new Error(String(r.status)); });
      opening.current = null;
      setMsg({ ok: true, text: `Dotazník na tabletu ${t.name} je zrušený.` });
    } catch {
      setMsg({ ok: false, text: "Dotazník se nepodařilo zrušit, mezitím ho pacient možná odeslal." });
    }
    setBusy(null); load();
  }

  async function remove(t: Tablet) {
    await fetch(`/api/v1/kiosk/tablets/${encodeURIComponent(t.id)}`, { method: "DELETE" }).catch(() => {});
    load();
  }

  const visible = tablets ?? [];
  return (
    <Card title="Odeslat dotazník na tablet" description="Tablet nastavený v Nastavení čeká v režimu tablet. Vyberte pacienta výše a klikněte na tablet, na kterém se má dotazník otevřít.">
      {tablets === null && <p className="text-muted">Načítám tablety…</p>}
      {tablets !== null && visible.length === 0 && (
        <p className="text-muted">Zatím není žádný tablet připravený. Na tabletu při přihlášení zaškrtněte <strong>Toto zařízení je tablet</strong> a zadejte název, nebo ho po přihlášení nastavte {isDoctor ? <>v <strong>Nastavení → Tento tablet</strong></> : <>odkazem <strong>Nastavit toto zařízení jako tablet</strong> níže</>}.</p>
      )}
      <ul className="grid gap-3 sm:grid-cols-2" data-testid="tablet-list">
        {visible.map((t) => (
          <li key={t.id} className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-lg font-semibold">{t.name}</span>
              <StatusDot tone={t.online ? "ok" : "neutral"}>{t.online ? (t.waiting ? "otevírá se" : "připraven") : "nedostupný"}</StatusDot>
            </div>
            {t.state && (
              <p className="text-[0.92rem]" data-testid={`tablet-state-${t.name}`} aria-live="polite">
                <StatusDot tone={STATE[t.state].tone}><strong className="font-semibold">{STATE[t.state].text}</strong></StatusDot>
                <span className="text-muted"> · {t.patient_display}{t.state === "done" && t.ess_total != null ? ` · ESS ${t.ess_total}` : ""} · {hhmm(t.state_at)}</span>
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              {(t.state === "sent" || t.state === "filling") && <Button variant="danger" disabled={busy === t.id} onClick={() => cancel(t)}>Zrušit dotazník</Button>}
              <Button disabled={!t.online || busy === t.id || !patientId} onClick={() => open(t, patientId, patientLabel)}>Otevřít na tomto tabletu</Button>
              <Button variant="ghost" disabled={!t.online || busy === t.id} onClick={() => open(t, "demo", "demo")}>Demo</Button>
              {!t.online && <Button variant="ghost" onClick={() => remove(t)}>Odebrat</Button>}
            </div>
          </li>
        ))}
      </ul>
      {msg && <p role={msg.ok ? "status" : "alert"} className={`mt-3 font-medium ${msg.ok ? "text-emerald-800" : "text-red-800"}`}>{msg.text}</p>}
      <p className="mt-3 text-sm text-muted">Pacient: <strong>{patientLabel || "není vybrán"}</strong>. {isDoctor
        ? <>Nový tablet nastavíte v <Link href="/nastaveni#tablet" className="text-primary underline">Nastavení → Tento tablet</Link>.</>
        : <>Je tohle zařízení tablet? <Link href="/tablet" className="text-primary underline" data-testid="setup-tablet">Nastavit toto zařízení jako tablet</Link></>}</p>
    </Card>
  );
}
