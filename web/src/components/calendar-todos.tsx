"use client";

// Úkoly ambulance v kalendáři (TODO list): společný seznam pro lékaře a sestry, volitelně s termínem.
// Prošlé úkoly jsou zvýrazněné, hotové se schovají pod „Hotové“. Data: /api/v1/todos (backend, SQLite).
import { useCallback, useEffect, useState } from "react";
import { Plus, X } from "@/components/icons";
import { Button, Card, ErrorBox } from "@/components/ui";
import { api, czDate, postJson } from "@/lib/api";

type Todo = { id: number; text: string; due: string | null; done: boolean; overdue: boolean; created_by: string | null; done_by: string | null };
const field = "h-11 rounded-md border border-line bg-white px-3 text-[16px]";

export function CalendarTodos({ today }: { today: string }) {
  const [data, setData] = useState<{ open: Todo[]; done: Todo[] } | null>(null);
  const [text, setText] = useState("");
  const [due, setDue] = useState("");
  const [showDone, setShowDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fail = (e: unknown) => setError(e instanceof Error ? e.message : String(e));

  const load = useCallback(() => {
    api<{ open: Todo[]; done: Todo[] }>("/todos").then(setData).catch(fail);
  }, []);
  useEffect(load, [load]);

  async function run(p: Promise<unknown>) {
    setError(null);
    try { await p; load(); } catch (e) { fail(e); }
  }
  async function add(e: React.FormEvent) {
    e.preventDefault();
    const t = text.trim(), d = due;
    if (!t) return;
    setText(""); setDue(""); // pole hned volné pro další úkol; při chybě se text vrátí
    setError(null);
    try { await postJson("/todos", { text: t, due: d || null }); load(); }
    catch (err) { fail(err); setText(t); setDue(d); }
  }

  const row = (t: Todo) => (
    <li key={t.id} className="flex items-center gap-3 py-1.5" data-testid="todo-item">
      <label className="flex min-h-11 flex-1 cursor-pointer items-center gap-3">
        <input type="checkbox" checked={t.done} className="size-5 shrink-0"
          onChange={() => run(postJson(`/todos/${t.id}`, { done: !t.done }, "PATCH"))} />
        <span className="min-w-0">
          <span className={`block ${t.done ? "text-muted line-through" : ""}`}>{t.text}</span>
          {(t.created_by || (t.done && t.done_by)) && (
            <span className="block text-xs text-muted">{[t.created_by && `zadal(a) ${t.created_by}`, t.done && t.done_by && `hotovo: ${t.done_by}`].filter(Boolean).join(" · ")}</span>
          )}
        </span>
      </label>
      {t.due && (
        <span className={`shrink-0 text-sm tabular-nums ${t.overdue ? "font-semibold text-bad" : t.due === today ? "font-semibold text-primary" : "text-muted"}`}>
          {t.due === today ? "dnes" : `do ${czDate(t.due)}`}{t.overdue ? " (prošlé)" : ""}
        </span>
      )}
      <button type="button" aria-label={`Smazat úkol ${t.text}`} onClick={() => run(api(`/todos/${t.id}`, { method: "DELETE" }))}
        className="inline-flex size-11 shrink-0 items-center justify-center rounded-md text-muted hover:bg-bad-soft hover:text-bad">
        <X className="size-4" aria-hidden="true" />
      </button>
    </li>
  );

  const open = data?.open ?? [];
  return (
    <Card title={`Úkoly ambulance${open.length ? ` (${open.length})` : ""}`} description="Společný seznam pro lékaře a sestry.">
      <form onSubmit={add} className="flex flex-wrap gap-2" data-testid="todo-form">
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={300} placeholder="Nový úkol, např. zavolat S012 kvůli masce"
          aria-label="Nový úkol" className={`${field} min-w-0 flex-1 basis-64`} />
        <input type="date" value={due} min={today} onChange={(e) => setDue(e.target.value)} aria-label="Termín úkolu (volitelné)" className={field} />
        <Button type="submit" disabled={!text.trim()}><Plus className="size-4" aria-hidden="true" />Přidat</Button>
      </form>
      <ErrorBox error={error} />
      {data && open.length === 0 && <p className="mt-3 text-muted">Žádné otevřené úkoly.</p>}
      {open.length > 0 && <ul className="mt-2 max-h-80 divide-y divide-line overflow-y-auto" tabIndex={0} aria-label="Otevřené úkoly">{open.map(row)}</ul>}
      {data && data.done.length > 0 && (
        <div className="mt-2">
          <button type="button" onClick={() => setShowDone(!showDone)} aria-expanded={showDone} className="min-h-11 text-sm font-semibold text-primary underline">
            {showDone ? "Skrýt hotové" : `Hotové (${data.done.length})`}
          </button>
          {showDone && <ul className="divide-y divide-line">{data.done.map(row)}</ul>}
        </div>
      )}
    </Card>
  );
}
