"use client";

// Kostra tabletového dotazníku ESS. Claude-3 ji rozšíří o QR/kiosk token,
// krokování po jedné otázce, antropometrii a offline frontu (issue „Tablet ESS“).
import { useState } from "react";
import { ESS_ANSWERS, ESS_ITEMS, bmi, essInterpretation, essTotal, type EssAnswers } from "@/lib/ess";

export default function Dotaznik() {
  const [answers, setAnswers] = useState<Partial<EssAnswers>>({});
  const [height, setHeight] = useState("");
  const [weight, setWeight] = useState("");
  const [result, setResult] = useState<string | null>(null);
  const total = essTotal(answers);
  const bmiValue = bmi(Number(height), Number(weight));

  async function submit() {
    if (total === null) return;
    const res = await fetch("/api/v1/kiosk/sessions/demo/submit", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        answers,
        height_cm: height ? Number(height) : null,
        weight_kg: weight ? Number(weight) : null,
        weight_method: "reported",
      }),
    });
    const body = await res.json().catch(() => ({}));
    setResult(res.ok ? `Uloženo. Skóre ESS ${body.ess_total}.` : `Chyba: ${body.detail ?? body.error ?? res.status}`);
  }

  return (
    <main className="mx-auto max-w-3xl px-4 py-8 text-lg">
      <h1 className="text-3xl font-semibold">Epworthská škála spavosti</h1>
      <p className="mt-2 text-slate-600">
        Dřímáte nebo usínáte v níže popsaných situacích? (nejedná se o únavu) Otázky se týkají Vašeho běžného
        života v poslední době.
      </p>

      <ol className="mt-6 flex flex-col gap-6">
        {ESS_ITEMS.map((item, idx) => (
          <li key={item.linkId}>
            <fieldset>
              <legend className="font-medium">
                {idx + 1}. {item.text}
              </legend>
              <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-4">
                {ESS_ANSWERS.map((a) => {
                  const selected = answers[item.linkId] === a.value;
                  return (
                    <button
                      key={a.value}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => setAnswers((prev) => ({ ...prev, [item.linkId]: a.value }))}
                      className={`min-h-12 rounded-lg border px-3 py-2 text-left ${
                        selected ? "border-slate-900 bg-slate-900 text-white" : "border-slate-300 bg-white"
                      }`}
                    >
                      <span className="block text-2xl font-semibold">{a.value}</span>
                      <span className="block text-sm">{a.label}</span>
                    </button>
                  );
                })}
              </div>
            </fieldset>
          </li>
        ))}
      </ol>

      <div className="mt-8 grid grid-cols-2 gap-4">
        <label className="flex flex-col">
          Výška (cm)
          <input inputMode="numeric" className="min-h-12 rounded-lg border px-3" value={height} onChange={(e) => setHeight(e.target.value)} />
        </label>
        <label className="flex flex-col">
          Váha (kg)
          <input inputMode="decimal" className="min-h-12 rounded-lg border px-3" value={weight} onChange={(e) => setWeight(e.target.value)} />
        </label>
      </div>

      <p className="mt-6" aria-live="polite">
        {total === null ? "Vyplňte všech 8 situací." : `Celkové skóre: ${total} – ${essInterpretation(total).label}`}
        {bmiValue !== null && ` · BMI ${bmiValue}`}
      </p>

      <button
        type="button"
        disabled={total === null}
        onClick={submit}
        className="mt-4 min-h-12 rounded-lg bg-slate-900 px-6 text-white disabled:opacity-40"
      >
        Odeslat
      </button>
      {result && <p className="mt-4">{result}</p>}
    </main>
  );
}
