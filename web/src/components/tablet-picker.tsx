"use client";

// Výběr tabletu pro personál: tablety v režimu tablet (/tablet) se objeví samy, jedním klikem se na vybraném otevře dotazník.
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Button, Card, StatusDot } from "@/components/ui";
import { api, postJson } from "@/lib/api";

type Tablet = { id: string; name: string; online: boolean; waiting: boolean };

export function TabletPicker({ patientId, patientLabel }: { patientId: string; patientLabel: string }) {
  const [tablets, setTablets] = useState<Tablet[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(() => api<Tablet[]>("/kiosk/tablets").then(setTablets).catch(() => setTablets((t) => t ?? [])), []);
  useEffect(() => {
    load();
    const t = setInterval(load, 3000);
    return () => clearInterval(t);
  }, [load]);

  async function open(t: Tablet, pid: string, label: string) {
    setBusy(t.id); setMsg(null);
    try {
      await postJson(`/kiosk/tablets/${encodeURIComponent(t.id)}/open`, { patient_id: pid });
      setMsg({ ok: true, text: `Dotazník (${label}) se otevírá na tabletu ${t.name}.` });
    } catch (e) {
      const offline = e instanceof Error && e.message.includes("tablet_offline");
      setMsg({ ok: false, text: offline ? `Tablet ${t.name} je nedostupný, zkontrolujte, že je zapnutý v režimu tablet.` : "Dotazník se nepodařilo odeslat, zkuste to znovu." });
    }
    setBusy(null); load();
  }

  async function remove(t: Tablet) {
    await fetch(`/api/v1/kiosk/tablets/${encodeURIComponent(t.id)}`, { method: "DELETE" }).catch(() => {});
    load();
  }

  const visible = tablets ?? [];
  return (
    <Card title="Odeslat dotazník na tablet" description="Tablet se přihlásí do režimu tablet, pojmenuje se a čeká. Vyberte pacienta výše a klikněte na tablet, na kterém se má dotazník otevřít.">
      {tablets === null && <p className="text-muted">Načítám tablety…</p>}
      {tablets !== null && visible.length === 0 && (
        <p className="text-muted">Zatím není žádný tablet v režimu tablet. Na tabletu otevřete adresu <strong>/tablet</strong> (nebo na něm klikněte na „Toto zařízení bude tablet“ níže) a pojmenujte ho.</p>
      )}
      <ul className="grid gap-3 sm:grid-cols-2" data-testid="tablet-list">
        {visible.map((t) => (
          <li key={t.id} className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-lg font-semibold">{t.name}</span>
              <StatusDot tone={t.online ? "ok" : "neutral"}>{t.online ? (t.waiting ? "otevírá se" : "připraven") : "nedostupný"}</StatusDot>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button disabled={!t.online || busy === t.id || !patientId} onClick={() => open(t, patientId, patientLabel)}>Otevřít na tomto tabletu</Button>
              <Button variant="ghost" disabled={!t.online || busy === t.id} onClick={() => open(t, "demo", "demo")}>Demo</Button>
              {!t.online && <Button variant="ghost" onClick={() => remove(t)}>Odebrat</Button>}
            </div>
          </li>
        ))}
      </ul>
      {msg && <p role={msg.ok ? "status" : "alert"} className={`mt-3 font-medium ${msg.ok ? "text-emerald-800" : "text-red-800"}`}>{msg.text}</p>}
      <p className="mt-3 text-sm text-muted">Pacient: <strong>{patientLabel || "není vybrán"}</strong>. <Link href="/tablet" className="text-primary underline">Toto zařízení bude tablet</Link></p>
    </Card>
  );
}
