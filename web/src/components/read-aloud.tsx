"use client";

// Předčítání textu hlasem zařízení (Web Speech API, čeština). Pacienti mají v průměru 60 let a horší zrak;
// tlačítko se zobrazí jen tam, kde prohlížeč řeč umí. Nic se neposílá po síti, čte se lokálně.
import { useEffect, useState } from "react";
import { Volume2, VolumeX } from "@/components/icons";

export function ReadAloud({ text, label = "Přečíst nahlas", className = "" }: { text: string; label?: string; className?: string }) {
  const [supported, setSupported] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  useEffect(() => {
    const ok = typeof window !== "undefined" && "speechSynthesis" in window;
    void Promise.resolve().then(() => setSupported(ok));
    return () => { if (ok) window.speechSynthesis.cancel(); };
  }, [text]);
  if (!supported) return null;

  function toggle() {
    const synth = window.speechSynthesis;
    if (speaking) { synth.cancel(); setSpeaking(false); return; }
    synth.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = "cs-CZ";
    u.rate = 0.9; // pomaleji, srozumitelněji
    const cs = synth.getVoices().find((v) => v.lang.toLowerCase().startsWith("cs"));
    if (cs) u.voice = cs;
    u.onend = u.onerror = () => setSpeaking(false);
    setSpeaking(true);
    synth.speak(u);
  }
  const Icon = speaking ? VolumeX : Volume2;
  return (
    <button type="button" onClick={toggle} aria-pressed={speaking} data-testid="read-aloud"
      className={`inline-flex min-h-14 items-center gap-3 rounded-2xl border-2 border-primary bg-white px-5 text-xl font-semibold text-primary active:bg-primary-soft ${className}`}>
      <Icon aria-hidden="true" className="size-7" />{speaking ? "Zastavit" : label}
    </button>
  );
}
