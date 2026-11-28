import Link from "next/link";

export const metadata = { title: "Stránka nenalezena" };

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-lg flex-col justify-center gap-4 px-6">
      <p className="text-[0.9rem] font-semibold uppercase tracking-wide text-muted">Chyba 404</p>
      <h1 className="text-[2rem] font-bold">Stránka nenalezena</h1>
      <p className="text-muted">Adresa neexistuje nebo pacient už není v evidenci. Zkontrolujte odkaz, nebo pokračujte na přehled.</p>
      <Link href="/" className="inline-flex min-h-11 w-fit items-center rounded-md bg-primary px-5 font-semibold text-white hover:brightness-110">Na přehled</Link>
    </main>
  );
}
