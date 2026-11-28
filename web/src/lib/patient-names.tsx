"use client";

// Jména pacientů pro UI personálu (AGENTS.md §3: personál vidí jméno, RČ a datum narození; v demu fiktivní osoby).
// Seznamy z API (varování, termíny, žádosti, zprávy…) nesou jen pseudonym `S011 · žena · 58 let`; jméno doplníme
// z /patients, které se načte jednou za stránku a sdílí se mezi komponentami.
import { useEffect, useState } from "react";
import { api } from "@/lib/api";

type Row = { id: string; name?: string | null };
let cache: Promise<Map<string, string>> | null = null;

function load(): Promise<Map<string, string>> {
  cache ??= api<Row[]>("/patients")
    .then((rows) => new Map(rows.filter((r) => r.name).map((r) => [r.id, r.name as string])))
    .catch(() => { cache = null; return new Map<string, string>(); });
  return cache;
}

/** Mapa pseudonym → jméno (prázdná, dokud se nenačte nebo když API není dostupné). */
export function usePatientNames(): Map<string, string> {
  const [names, setNames] = useState<Map<string, string>>(new Map());
  useEffect(() => {
    let alive = true;
    void load().then((m) => { if (alive) setNames(m); });
    return () => { alive = false; };
  }, []);
  return names;
}

/** „Kateřina Pokorná“ nebo pseudonym, když jméno chybí. `display` = `S011 · žena · 58 let`. */
export function nameOr(names: Map<string, string>, id: string, display?: string | null): string {
  return names.get(id) ?? display ?? id;
}

/** Jméno pacienta pro seznamy a kalendář: „Kateřina Pokorná“, dokud se nenačte, pseudonym (`S011`). */
export function PatientName({ id, display }: { id: string; display?: string | null }) {
  const names = usePatientNames();
  return names.get(id) ?? (display ?? id).split(" · ")[0];
}
