"use client";

// Detail pacienta v modulu Cukr (náhled): čas v rozmezích, metriky, nálezy podle pravidel, denní profil (AGP)
// a průběh po dnech. Pacienti S0xx jsou titíž jako ve spánkovém centru (odkaz „Otevřít ve Spánku“).
import Link from "next/link";
import { useParams } from "next/navigation";
import { Suspense } from "react";
import { ChevronLeft, Moon } from "@/components/icons";
import { Card, Empty, Loading, PageHeader, StatStrip, StatusDot, alertClass, linkButton } from "@/components/ui";
import { AgpChart, DailyStrips, PreviewNotice, TirColumn } from "@/components/diabetes-ui";
import { DAYS, DX_LABEL, SEVERITY_CS, SOURCE, TARGETS, czDay, dayDate, display, dmRows } from "@/lib/diabetes";
import { czDate, fmt } from "@/lib/api";
import { rememberPurpose } from "@/lib/purpose";

function Detail() {
  const { id } = useParams<{ id: string }>();
  const r = dmRows().find((x) => x.p.id === id);
  if (!r) return (
    <div className="space-y-4">
      <PageHeader title="Pacient nenalezen" crumb="Cukr · diabetologie" />
      <Empty>Pacient {id} v modulu Cukr není. <Link href="/diabetes/pacienti" className="font-semibold text-primary underline">Zpět na seznam</Link></Empty>
    </div>
  );
  const { p, m, f, values } = r;
  const t = TARGETS[p.targets];
  const lab = p.hba1c[p.hba1c.length - 1];
  const from = dayDate(0), to = dayDate(DAYS - 1);
  return (
    <div className="space-y-6">
      <PageHeader
        back={<Link href="/diabetes/pacienti" className="mb-2 inline-flex min-h-10 items-center gap-1 text-[0.92rem] font-semibold text-primary hover:underline"><ChevronLeft aria-hidden="true" className="size-4" />Pacienti</Link>}
        crumb={`Cukr · ${display(p)}`}
        title={p.name}
        sub={`RČ ${p.rc} · nar. ${czDate(p.birthDate)} · ${p.age} let · ${DX_LABEL[p.dx]} (${p.dx})`}
        actions={p.sleep && (
          <Link href={`/pacienti/${p.id}`} onClick={() => rememberPurpose("sleep")} className={linkButton("secondary")} data-testid="open-in-sleep">
            <Moon aria-hidden="true" className="size-[18px]" /> Otevřít ve Spánku
          </Link>
        )}
      />
      <PreviewNotice>Syntetická data senzoru za {DAYS} dní ({czDay(from)}–{czDay(to)}), výpočet podle konsenzu TIR, bez napojení na server.</PreviewNotice>

      <StatStrip label="Metriky ze senzoru" items={[
        { label: "Průměrná glykémie", value: <>{fmt(m.mean)} <span className="text-[1rem] font-semibold text-muted">mmol/l</span></>, hint: `SD ${fmt(m.sd)} mmol/l` },
        { label: "GMI", value: <>{m.gmi ?? "–"} <span className="text-[1rem] font-semibold text-muted">mmol/mol</span></>, hint: "odhad HbA1c z dat senzoru" },
        { label: "HbA1c (laboratoř)", value: <>{lab.value} <span className="text-[1rem] font-semibold text-muted">mmol/mol</span></>, hint: czDate(lab.date) },
        { label: "Variabilita (CV)", value: `${fmt(m.cv)} %`, hint: "cíl do 36 %", tone: m.cv !== null && m.cv > 36 ? "warn" : undefined },
        { label: "Senzor nošen", value: `${fmt(m.coverage, 0)} %`, hint: m.lastDataDaysAgo ? `poslední data před ${m.lastDataDaysAgo} dny` : "cíl alespoň 70 %", tone: m.coverage < 70 ? "warn" : undefined },
      ]} />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
        <Card title="Čas v rozmezích" description={`${DAYS} dní, ${t.label}`}>
          <TirColumn m={m} targets={t} />
        </Card>
        <Card title="Nálezy podle pravidel" description={`${SOURCE}. Pozorování pro lékaře, ne doporučení léčby.`}>
          {f.length === 0 ? (
            <p className="flex items-center gap-2 rounded-lg bg-ok-soft px-4 py-3 text-ok" data-testid="dm-findings-ok"><StatusDot tone="ok">Všechny sledované metriky jsou v cíli.</StatusDot></p>
          ) : (
            <ul className="space-y-2" data-testid="dm-findings">
              {f.map((x) => (
                <li key={x.code} className={`rounded-lg border-l-4 px-4 py-2.5 ${alertClass(x.severity)}`}>
                  <p className="font-semibold"><span className="sr-only">Závažnost {SEVERITY_CS[x.severity]}: </span>{x.title}</p>
                  <p className="text-[0.95rem] text-foreground/80">{x.text}</p>
                </li>
              ))}
            </ul>
          )}
          <dl className="mt-5 grid gap-x-6 gap-y-3 border-t border-line pt-4 text-[0.95rem] sm:grid-cols-2">
            <div><dt className="text-[0.85rem] text-muted">Léčba</dt><dd>{p.therapy}</dd></div>
            <div><dt className="text-[0.85rem] text-muted">Senzor a cloud</dt><dd>{p.sensor} · {p.cloud}</dd></div>
            <div><dt className="text-[0.85rem] text-muted">HbA1c v čase</dt><dd className="tabular-nums">{p.hba1c.map((h) => `${h.value} (${czDate(h.date)})`).join(" → ")}</dd></div>
            <div><dt className="text-[0.85rem] text-muted">Další kontrola</dt><dd className="tabular-nums">{czDate(p.nextVisit)}</dd></div>
            {p.sleep && (
              <div className="sm:col-span-2"><dt className="text-[0.85rem] text-muted">Ve spánkovém centru</dt>
                <dd><StatusDot tone={p.sleep.tone}>{p.sleep.text}</StatusDot></dd></div>
            )}
          </dl>
        </Card>
      </div>

      <Card title="Denní profil glykémie (AGP)" description={`Všech ${DAYS} dní složených do jednoho dne. Úzké a ploché pásmo uvnitř zelené plochy je cíl.`}>
        <AgpChart values={values} />
      </Card>

      <Card title="Den po dni" description="Procento je čas v cílovém rozmezí za den. Červená tečka je hodnota pod 3,9 mmol/l, mezera v křivce je výpadek senzoru.">
        <DailyStrips values={values} />
      </Card>
    </div>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<Loading />}>
      <Detail />
    </Suspense>
  );
}
