"use client";

// Toast při změně stavu žádosti o pomůcky kdekoli v aplikaci personálu (AppShell): pacient poslal novou žádost
// z mobilní aplikace, nebo se změnil stav (připraveno, vyřízeno, nelze vyřídit). Každých 10 s porovná stav žádostí
// s minulým načtením (GET /component-requests); první načtení jen nastaví výchozí stav. Změny udělané v tomto okně
// se nehlásí (lib/aid-own-changes.ts).
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { PackageCheck, PackagePlus, PackageX, type LucideIcon } from "@/components/icons";
import { api } from "@/lib/api";
import { takeOwnAidChange } from "@/lib/aid-own-changes";
import { nameOr, usePatientNames } from "@/lib/patient-names";
import { TOAST_MS, ToastCard, type ToastTone } from "@/components/toast";

type Status = "open" | "ready" | "done" | "rejected";
type Req = { id: number; patient_id: string; patient_display: string; labels: string[]; note: string | null; status: Status; reason: string | null };
type Change = Req & { key: string; prev: Status | null };

const POLL_MS = 10_000;
const BULK = 5; // víc změn naráz = hromadná změna (např. obnova demo dat), toasty se nezobrazí
const STATE: Record<Status, string> = { open: "nová", ready: "připraveno", done: "vyřízeno", rejected: "nelze vyřídit" };
const LOOK: Record<Status, { title: string; icon: LucideIcon; tone: ToastTone }> = {
  open: { title: "Nová žádost o pomůcky", icon: PackagePlus, tone: "primary" },
  ready: { title: "Pomůcky jsou připravené k vyzvednutí", icon: PackageCheck, tone: "info" },
  done: { title: "Žádost o pomůcky vyřízena", icon: PackageCheck, tone: "ok" },
  rejected: { title: "Žádost o pomůcky nelze vyřídit", icon: PackageX, tone: "warn" },
};

export function AidRequestToasts() {
  const names = usePatientNames();
  const [toasts, setToasts] = useState<Change[]>([]);
  const seen = useRef<Map<number, Status> | null>(null); // id → poslední známý stav; null = ještě nenačteno
  const maxId = useRef(0);

  useEffect(() => {
    const tick = () => api<Req[]>("/component-requests?status=all&days=90").then((rows) => {
      const first = seen.current === null;
      const map = seen.current ?? new Map<number, Status>();
      const changes: Change[] = [];
      for (const r of rows) {
        const prev = map.get(r.id);
        // nová žádost = vyšší id než všechny dosud viděné (starší žádost, která jen přišla do okna 90 dní, nová není)
        if (!first && (prev === undefined ? r.id > maxId.current : prev !== r.status)) {
          changes.push({ ...r, prev: prev ?? null, key: `${r.id}-${r.status}` });
        }
        map.set(r.id, r.status);
      }
      seen.current = map;
      maxId.current = rows.reduce((m, r) => Math.max(m, r.id), maxId.current);
      const fresh = changes.filter((c) => !takeOwnAidChange(c.id, c.status)).sort((a, b) => a.id - b.id);
      if (fresh.length && fresh.length <= BULK) setToasts((t) => [...t.filter((x) => !fresh.some((f) => f.id === x.id)), ...fresh].slice(-3));
    }).catch(() => undefined);
    tick();
    const t = setInterval(tick, POLL_MS);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    if (!toasts.length) return;
    const t = setTimeout(() => setToasts((x) => x.slice(1)), TOAST_MS);
    return () => clearTimeout(t);
  }, [toasts]);

  const close = (key: string) => setToasts((t) => t.filter((x) => x.key !== key));
  return toasts.map((c) => {
    const look = LOOK[c.status] ?? LOOK.open;
    const title = c.prev && c.status === "open" ? "Žádost o pomůcky je znovu otevřená" : look.title;
    return (
      <ToastCard key={c.key} icon={look.icon} tone={look.tone} title={title} onClose={() => close(c.key)} testId="aid-toast">
        <p className="text-[0.92rem]">
          <Link href={`/pacienti/${c.patient_id}`} onClick={() => close(c.key)} className="font-semibold text-primary underline underline-offset-2">
            {nameOr(names, c.patient_id, c.patient_display)}
          </Link>
          {c.labels.length ? ` · ${c.labels.join(", ")}` : ""}
        </p>
        {c.prev && <p className="text-[0.85rem] text-muted">Stav: {STATE[c.prev] ?? c.prev} → {STATE[c.status] ?? c.status}</p>}
        {c.status === "rejected" && c.reason && <p className="line-clamp-2 text-[0.85rem] text-muted">Důvod: {c.reason}</p>}
        {!c.prev && c.note && <p className="line-clamp-2 text-[0.85rem] text-muted">„{c.note}“</p>}
        {(c.status === "open" || c.status === "ready") && (
          <Link href={`/pomucky?pacient=${c.patient_id}&zadost=${c.id}`} onClick={() => close(c.key)}
            className="mt-1 inline-flex min-h-9 items-center text-[0.9rem] font-semibold text-primary underline underline-offset-2">Otevřít žádost</Link>
        )}
      </ToastCard>
    );
  });
}
