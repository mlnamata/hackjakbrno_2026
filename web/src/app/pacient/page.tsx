import { Suspense } from "react";
import { AppEntry } from "./entry";

// Vstup do aplikace pacienta: zapamatovaný telefon jde rovnou do aplikace, jinak přihlášení přes Identitu občana.
export default function Page() {
  return <Suspense fallback={null}><AppEntry /></Suspense>;
}
