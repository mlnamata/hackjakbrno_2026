"use client";

// Role přihlášeného uživatele pro skrytí karet, ke kterým role nemá přístup (bez zbytečných volání API s 403).
// Jedno načtení /api/auth/me na celou stránku.
import { useEffect, useState } from "react";

export type Role = "admin" | "doctor" | "nurse" | "demo";
let cached: Promise<Role | null> | null = null;
const fetchRole = () => (cached ??= fetch("/api/auth/me", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((m) => (m?.role as Role) ?? null).catch(() => null));

/** `undefined` = ještě se načítá, `null` = nepřihlášen. */
export function useRole(): Role | null | undefined {
  const [role, setRole] = useState<Role | null | undefined>(undefined);
  useEffect(() => { let alive = true; fetchRole().then((r) => alive && setRole(r)); return () => { alive = false; }; }, []);
  return role;
}
/** Sestra nemá zprávy pro lékaře, telemetrii ani podobné pacienty (lib/auth.ts NURSE_API_DENIED). */
export const canDoctorCards = (r: Role | null | undefined) => r === "admin" || r === "doctor" || r === "demo";
