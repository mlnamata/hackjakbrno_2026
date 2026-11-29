// Nahrání stavů aplikace pro cinematic video (prezentace/03_VIDEO_CINEMATIC.md).
// Každý krok = ostrý 2x screenshot + bounding boxy prvků (pro kurzor, klik a zoom v Remotion).
//   node prezentace/capture/capture.mjs [kapitola,…]     kapitoly: tablet,import,report,nis,home,research
// Výstup: prezentace/video/public/cap/<kapitola>/<krok>.png + layout.json (sloučený).
// Data: vymyšlení pacienti (S001 Alena Hrubá, S011 Kateřina Pokorná), produkce s demo přihlášením.
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const { chromium } = createRequire(import.meta.url)("../../tests/e2e/node_modules/playwright/index.js");
const BASE = (process.env.BASE ?? "http://localhost:3000").replace(/\/+$/, ""); // lokální web + backend v Dockeru
const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, "../video/public/cap");
const LAYOUT = path.join(OUT, "layout.json");
const layout = fs.existsSync(LAYOUT) ? JSON.parse(fs.readFileSync(LAYOUT, "utf8")) : {};
const only = process.argv[2]?.split(",");

const HIDE = `::-webkit-scrollbar{display:none!important} html{scrollbar-width:none!important}
  *{caret-color:transparent!important} nextjs-portal{display:none!important}`;

const browser = await chromium.launch();

async function ctx(viewport, dsf = 2, extra = {}) {
  const c = await browser.newContext({ viewport, deviceScaleFactor: dsf, locale: "cs-CZ", timezoneId: "Europe/Prague", ...extra });
  await c.addInitScript((css) => {
    addEventListener("DOMContentLoaded", () => { const s = document.createElement("style"); s.textContent = css; document.head.appendChild(s); });
  }, HIDE);
  return c;
}

async function login(page, who = "quick-lekar") {
  await page.goto(`${BASE}/prihlaseni`);
  await page.getByTestId(who).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/prihlaseni"));
}

async function settle(page, ms = 700) {
  await page.waitForLoadState("networkidle", { timeout: 5000 }).catch(() => {});
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(ms);
}

/** Snímek stavu. targets: {jméno: Locator}; boxy v CSS px vůči snímku (fullPage = souřadnice stránky). */
async function snap(page, chapter, id, targets = {}, { fullPage = false, ms } = {}) {
  await settle(page, ms);
  if (fullPage) { await page.evaluate(() => scrollTo(0, 0)); await page.waitForTimeout(300); } // fixní sidebar jinak ujede
  const dir = path.join(OUT, chapter);
  fs.mkdirSync(dir, { recursive: true });
  await page.screenshot({ path: path.join(dir, `${id}.png`), fullPage });
  const vp = page.viewportSize();
  const sy = fullPage ? await page.evaluate(() => scrollY) : 0;
  const boxes = {};
  for (const [k, loc] of Object.entries(targets)) {
    const b = await loc.first().boundingBox().catch(() => null);
    if (b) boxes[k] = { x: Math.round(b.x), y: Math.round(b.y + sy), w: Math.round(b.width), h: Math.round(b.height) };
    else console.log(`    ! box ${k} nenalezen`);
  }
  const h = fullPage ? await page.evaluate(() => document.documentElement.scrollHeight) : vp.height;
  layout[`${chapter}/${id}`] = { w: vp.width, h, boxes };
  fs.writeFileSync(LAYOUT, JSON.stringify(layout, null, 1));
  console.log(`  ✓ ${chapter}/${id}`, Object.keys(boxes).join(","));
}

const chapters = {
  // 1 · Pacient přichází: kiosk → tablet (ESS po jedné otázce) → přehled lékaře s toastem
  async tablet() {
    const doc = await (await ctx({ width: 1920, height: 1080 })).newPage();
    await login(doc);
    await doc.goto(`${BASE}/`);
    await doc.getByText(/Zprávy pro lékaře|Varování k vyřízení/).first().waitFor({ timeout: 60_000 });
    await doc.getByText("Načítám").first().waitFor({ state: "hidden", timeout: 30_000 }).catch(() => {});
    await snap(doc, "tablet", "doc-before", {}, { ms: 2500 });

    const tab = await (await ctx({ width: 1180, height: 820 }, 2, { hasTouch: true })).newPage();
    // Sestra: Dotazník pro pacienta → Vybrat pacienta → řádek Alena Hrubá → Předat tablet.
    // Párování s fyzickým tabletem nahrazuje stejné API, které tlačítko volá (relace pro S001).
    const nurse = await (await ctx({ width: 1920, height: 1080 })).newPage();
    await login(nurse, "quick-sestra");
    await nurse.goto(`${BASE}/kiosk`);
    await snap(nurse, "tablet", "kiosk", { pick: nurse.getByTestId("kiosk-pick") }, { ms: 2000 });
    await nurse.getByTestId("kiosk-pick").click();
    await nurse.getByTestId("ps-quick").pressSequentially("Alena Hrubá", { delay: 40 });
    const row = nurse.getByTestId("ps-results").locator("tr").filter({ hasText: "Alena Hrubá" });
    await row.getByRole("button", { name: "Předat tablet" }).waitFor({ timeout: 30_000 });
    await snap(nurse, "tablet", "pick", { hand: row.getByRole("button", { name: "Předat tablet" }), row, search: nurse.getByTestId("ps-quick") });
    const r = await nurse.request.post(`${BASE}/api/v1/kiosk/sessions`, { data: { patient_id: "S001", questionnaire: "ess" } });
    if (!r.ok()) throw new Error(`kiosk session ${r.status()}`);
    const { url } = await r.json();
    await tab.goto(`${BASE}${url}`);
    await tab.getByRole("button", { name: "Začít" }).waitFor({ timeout: 20_000 });
    await snap(tab, "tablet", "start", { start: tab.getByRole("button", { name: "Začít" }) });
    await tab.getByRole("button", { name: "Začít" }).click();
    const answers = [3, 2, 1, 2, 3, 1, 0, 2]; // ESS 14
    for (let i = 0; i < 8; i++) {
      const btn = tab.getByRole("button", { name: /^\d/ }).nth(answers[i]);
      await snap(tab, "tablet", `q${i + 1}`, { answer: btn }, { ms: 500 });
      await btn.click();
      await tab.waitForTimeout(500);
    }
    await tab.getByLabel("Výška (cm)").fill("168");
    await tab.getByLabel("Váha (kg)").fill("85");
    await snap(tab, "tablet", "body", { next: tab.getByRole("button", { name: /Dál/ }), height: tab.getByLabel("Výška (cm)") });
    await tab.getByRole("button", { name: /Dál/ }).click();
    const send = tab.getByRole("button", { name: "Odeslat" });
    await send.waitFor();
    await snap(tab, "tablet", "summary", { send });
    await send.click();
    await tab.getByRole("status").filter({ hasText: /Děkujeme|Skóre/ }).first().waitFor({ timeout: 20_000 });
    await snap(tab, "tablet", "done", { status: tab.getByRole("status").first() });

    // lékař: toast a nový dotazník v přehledu
    const toast = doc.getByText(/odeslal dotazník/i);
    await toast.first().waitFor({ timeout: 30_000 }).catch(() => console.log("    ! toast se neukázal"));
    await snap(doc, "tablet", "doc-toast", {
      toast: doc.locator("[data-testid=submission-toast], [role=status]").filter({ hasText: /dotazník/i }),
      card: doc.locator("section, div").filter({ has: doc.getByRole("heading", { name: /Nové dotazníky/ }) }).last(),
      row: doc.getByText(/ESS 14/).first(),
    }, { ms: 2500 });
  },

  // 2 · Diagnostika: import Nox PSG S001 → tabulka hodnot + nesoulad → potvrzení
  async import() {
    const d = await (await ctx({ width: 1920, height: 1080 })).newPage();
    await login(d);
    await d.goto(`${BASE}/import`);
    const sample = d.getByTestId("import-samples").getByText("nox_S001_psg.json");
    await snap(d, "import", "page", { sample });
    await sample.click();
    await d.getByText("Nesoulad v datech").waitFor({ timeout: 30_000 });
    await snap(d, "import", "parsed", {
      table: d.getByText("Hodnoty (lze opravit)").locator("xpath=ancestor::*[self::section or contains(@class,'rounded')][1]"),
      mismatch: d.getByText("Nesoulad v datech").locator("xpath=ancestor::*[@role='alert' or contains(@class,'rounded')][1]"),
      patient: d.getByText(/Alena Hrubá/).first(),
      confirm: d.getByRole("button", { name: /Potvrdit a zapsat/ }),
    }, { fullPage: true });
    await d.getByRole("button", { name: /Potvrdit a zapsat/ }).click();
    const ok = d.getByRole("status").filter({ hasText: /Importováno|Import potvrzen/ });
    await ok.waitFor({ timeout: 30_000 });
    await snap(d, "import", "confirmed", { ok }, { fullPage: true });
  },

  // 3 · Zpráva: S001 → zpráva z titrace PSG → AI návrh → potvrzení → podpis a odeslání do NIS-A, pak NIS-B
  async report() {
    const d = await (await ctx({ width: 1920, height: 1080 })).newPage();
    await login(d);
    await d.goto(`${BASE}/pacienti/S001`);
    const mk = d.getByRole("button", { name: /titrace PSG/ });
    await d.getByRole("heading", { level: 1 }).waitFor({ timeout: 60_000 });
    await mk.waitFor();
    await snap(d, "report", "patient", { mk, h1: d.getByRole("heading", { level: 1 }) }, { ms: 2500 });
    await mk.click();
    await d.waitForURL(/\/zpravy\//, { timeout: 30_000 });
    await d.getByRole("heading", { level: 1 }).waitFor();
    await snap(d, "report", "editor", {}, { fullPage: true, ms: 1500 });
    const sec = d.locator("section").filter({ has: d.locator("#sec-doporuceni") });
    const ai = sec.getByRole("button", { name: "Návrh AI" });
    await ai.scrollIntoViewIfNeeded();
    await d.evaluate(() => scrollBy(0, 200));
    await snap(d, "report", "ai-before", { ai, sec });
    await ai.click();
    await d.getByRole("status").filter({ hasText: "AI návrh je připravený" }).waitFor({ timeout: 60_000 });
    const ok = sec.getByRole("button", { name: "Potvrdit", exact: true });
    await snap(d, "report", "ai-after", { sec, badge: sec.getByText("návrh AI"), ok }, { ms: 1200 });
    await ok.click();
    await snap(d, "report", "ai-confirmed", { sec, badge: sec.getByText(/potvrzen/i) }, { ms: 1200 });
    for (const b of await d.getByRole("button", { name: "Potvrdit", exact: true }).all()) await b.click().catch(() => {});
    await d.getByTestId("report-open-doc").click();
    const doc = d.getByTestId("report-doc");
    await doc.waitFor();
    await snap(doc.page(), "report", "doc", { confirm: doc.getByRole("button", { name: "Potvrdit návrh" }), sign: d.getByTestId("report-sign-send"), doc }, { ms: 1200 });
    await doc.getByRole("button", { name: "Potvrdit návrh" }).click().catch(() => console.log("    ! žádný AI návrh k potvrzení"));
    await snap(d, "report", "doc-confirmed", { sign: d.getByTestId("report-sign-send"), nis: doc.locator("#doc-nis") });
    await doc.locator("#doc-nis").selectOption("nis-a");
    await d.getByTestId("report-sign-send").click();
    await d.getByRole("status").filter({ hasText: /odeslána do nis-a/i }).waitFor({ timeout: 30_000 });
    await snap(d, "report", "sent-a", { status: d.getByRole("status").filter({ hasText: /nis-a/i }) });
    await d.getByTestId("report-preview").click();
    await doc.locator("#doc-nis").selectOption("nis-b");
    await d.getByTestId("report-sign-send").click();
    await d.getByRole("status").filter({ hasText: /odeslána do nis-b/i }).waitFor({ timeout: 30_000 });
    await snap(d, "report", "sent-b", { status: d.getByRole("status").filter({ hasText: /nis-b/i }) });
  },

  // 4 · Nezávislost na NIS: obě schránky se stejnou zprávou S001
  async nis() {
    const d = await (await ctx({ width: 1920, height: 1080 })).newPage();
    await login(d);
    await d.goto(`${BASE}/integrace`);
    await d.locator("pre").first().waitFor({ timeout: 20_000 });
    const boxA = d.getByRole("heading", { name: /Schránka NIS-A/ }).locator("xpath=..");
    const boxB = d.getByRole("heading", { name: /Schránka NIS-B/ }).locator("xpath=..");
    await snap(d, "nis", "inboxes", {
      a: boxA, b: boxB,
      a1: boxA.locator("pre").first(), b1: boxB.locator("pre").first(),
      cardA: d.getByText(/NIS-A \(AMIS-like/).locator("xpath=.."), cardB: d.getByText(/NIS-B \(budoucí/).locator("xpath=.."),
    }, { fullPage: true });
  },

  // 5 · Léčba doma: S011 varování → telefon pacienta → zprávy sestře → kalendář
  async home() {
    const d = await (await ctx({ width: 1920, height: 1080 })).newPage();
    await login(d);
    await d.goto(`${BASE}/pacienti/S011`);
    await d.getByText(/Nepoužívá přístroj/).first().waitFor({ timeout: 60_000 });
    await d.getByText(/nocí alespoň 4 hodiny/).first().waitFor({ timeout: 30_000 });
    await snap(d, "home", "s011", {
      warn: d.getByText(/Nepoužívá přístroj/).first().locator("xpath=.."),
      warnings: d.getByRole("heading", { name: /Varování/ }).locator("xpath=.."),
      strip: d.getByRole("img", { name: /Užívání přístroje/ }),
      header: d.getByRole("heading", { level: 1 }),
    }, { fullPage: true });

    const ph = await (await ctx({ width: 390, height: 844 }, 3, { hasTouch: true, isMobile: true })).newPage();
    const P = { fullPage: true, ms: 1500 };
    await ph.goto(`${BASE}/pacient/demo-S011`);
    await ph.getByRole("button", { name: /Už mám, skrýt/ }).click({ timeout: 8000 }).catch(() => {});
    await snap(ph, "home", "phone-home", { values: ph.getByTestId("app-values"), messages: ph.getByTestId("app-messages"), alert: ph.getByText(/noc/).first() }, P);
    await ph.getByTestId("app-values").click();
    await ph.getByRole("heading", { name: "Moje hodnoty" }).waitFor();
    await snap(ph, "home", "phone-values", {}, P);
    await ph.goto(`${BASE}/pacient/demo-S011`);
    await ph.getByTestId("app-messages").click();
    await ph.getByTestId("msg-new").click();
    await snap(ph, "home", "phone-msg-new", { topic: ph.getByTestId("msg-topic-maska") }, P);
    await ph.getByTestId("msg-topic-maska").click();
    await ph.getByTestId("msg-text").fill("Tři noci jsem přístroj nevydržela, maska mi tlačí na nose.");
    await snap(ph, "home", "phone-msg-typed", { send: ph.getByTestId("msg-send"), text: ph.getByTestId("msg-text") }, P);
    await ph.getByTestId("msg-send").click();
    await ph.getByTestId("msg-thread").getByText(/maska mi tlačí/).first().waitFor({ timeout: 20_000 });
    await snap(ph, "home", "phone-msg-sent", { thread: ph.getByTestId("msg-thread") }, P);

    await d.goto(`${BASE}/zpravy-pacientu`);
    const th = d.getByTestId("staff-threads").getByRole("button").filter({ hasText: /Pokorná|S011/ }).first();
    await th.waitFor({ timeout: 30_000 });
    await th.click();
    await d.getByTestId("staff-thread").getByText(/maska mi tlačí/).first().waitFor({ timeout: 20_000 });
    await snap(d, "home", "staff-thread", { thread: d.getByTestId("staff-thread"), reply: d.getByTestId("staff-reply"), msg: d.getByTestId("staff-thread").getByText(/maska mi tlačí/).first() }, { ms: 1500 });
    const reply = d.getByTestId("staff-reply");
    await reply.click();
    await reply.pressSequentially("Dobrý den, objednám Vás na kontrolu, masku vyměníme.", { delay: 15 });
    const send = d.getByRole("button", { name: "Odeslat odpověď" });
    await snap(d, "home", "staff-typed", { thread: d.getByTestId("staff-thread"), reply, send }, { ms: 600 });
    await send.click({ timeout: 10_000 }).catch((e) => console.log("    ! odeslání:", String(e.message).split("\n")[0]));
    await snap(d, "home", "staff-replied", { thread: d.getByTestId("staff-thread") }, { ms: 2000 });

    await d.goto(`${BASE}/kalendar`);
    await snap(d, "home", "calendar", {}, { ms: 1500 });
  },

  // Intro do decku (strana 4): poslední dvě otázky, souhrn s tlačítkem Odeslat, poděkování, přehled lékaře s toastem
  async intro() {
    const doc = await (await ctx({ width: 1920, height: 1080 })).newPage();
    await login(doc);
    await doc.goto(`${BASE}/`);
    await doc.getByText(/Zprávy pro lékaře|Varování k vyřízení/).first().waitFor({ timeout: 60_000 });
    await doc.waitForFunction(() => !document.body.innerText.includes("Načítám"), null, { timeout: 90_000 });
    await snap(doc, "intro", "doc-before", {}, { ms: 3000 });

    const nurse = await (await ctx({ width: 1920, height: 1080 })).newPage();
    await login(nurse, "quick-sestra");
    await nurse.goto(`${BASE}/kiosk`);
    let url;
    for (let k = 0; k < 12 && !url; k++) { // fetch ze stránky: jde přes proxy prohlížeče a s cookie přihlášení; backend se může ještě rozjíždět
      ({ url } = await nurse.evaluate(async () => {
        const res = await fetch("/api/v1/kiosk/sessions", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ patient_id: "S001", questionnaire: "ess" }) });
        return res.ok ? res.json() : {};
      }));
      if (!url) await nurse.waitForTimeout(5000);
    }
    if (!url) throw new Error("kiosk session se nepodařilo založit");
    const tab = await (await ctx({ width: 1180, height: 820 }, 2, { hasTouch: true })).newPage();
    await tab.goto(`${BASE}${url}`);
    await tab.getByRole("button", { name: "Začít" }).click({ timeout: 20_000 });
    const answers = [3, 2, 1, 2, 3, 1, 0, 2]; // ESS 14
    for (let i = 0; i < 8; i++) {
      await tab.getByText(`Otázka ${i + 1} z 8`).waitFor();
      const btn = tab.getByRole("button", { name: /^\d/ }).nth(answers[i]);
      if (i >= 6) await snap(tab, "intro", `q${i + 1}`, { answer: btn }, { ms: 500 });
      await btn.click();
      await tab.waitForTimeout(400);
    }
    await tab.getByLabel("Výška (cm)").fill("168");
    await tab.getByLabel("Váha (kg)").fill("85");
    await tab.getByRole("button", { name: /Dál/ }).click();
    const send = tab.getByRole("button", { name: "Odeslat" });
    await send.waitFor();
    await send.scrollIntoViewIfNeeded();
    await tab.evaluate(() => scrollBy(0, 120));
    await snap(tab, "intro", "summary", { send }, { ms: 600 });
    await send.click();
    await tab.getByRole("status").filter({ hasText: /Děkujeme|Skóre/ }).first().waitFor({ timeout: 20_000 });
    await snap(tab, "intro", "done", { status: tab.getByRole("status").first() }, { ms: 800 });

    await doc.bringToFront();
    const toast = doc.getByTestId("submission-toast").first();
    await toast.waitFor({ timeout: 120_000 });
    const link = toast.getByRole("link").first();
    await snap(doc, "intro", "doc-toast", { toast, link }, { ms: 1500 });
    // druhé video: klik na jméno v toastu → karta pacientky → karta Dotazníky (porovnání odpovědí)
    await link.click();
    await doc.waitForURL(/pacienti\/S001/, { timeout: 20_000 });
    const qs = doc.getByTestId("patient-questionnaires");
    await qs.waitFor({ timeout: 60_000 });
    for (let k = 0; k < 20 && (await qs.locator("table").first().locator("thead a, thead button").count()) < 2; k++) { // nový dotazník se propíše se zpožděním
      await doc.waitForTimeout(5000); await doc.reload(); await qs.waitFor({ timeout: 60_000 }); await doc.waitForTimeout(1500);
    }
    await snap(doc, "intro", "card", { table: qs.locator("table").first() }, { fullPage: true, ms: 3000 });
  },

  // ---- klipy do decku (prezentace/02 §2) -----------------------------------------------
  // Pomůcky: pacientka si v aplikaci řekne o masku, sestra vybere velikost, přidá do košíku a předepíše
  async dpomucky() {
    const d = await (await ctx({ width: 1920, height: 1080 })).newPage();
    await login(d, "quick-sestra");
    const req = await (await d.request.post(`${BASE}/api/v1/patient-app/demo-S011/component-requests`, { data: { components: ["maska"], note: "Maska mi tlačí na nose." } })).json();
    await d.goto(`${BASE}/pomucky?pacient=S011&zadost=${req.id}`);
    await d.getByTestId("aids-patient").waitFor({ timeout: 30_000 });
    const card = d.getByTestId("aids-catalog").locator("li").filter({ hasText: "Nosní maska" }).first();
    await card.waitFor({ timeout: 20_000 });
    const size = card.getByRole("button", { name: "M", exact: true });
    const add = card.getByRole("button", { name: "Přidat" });
    await snap(d, "deck", "pom-1", { patient: d.getByTestId("aids-patient"), card, size, add }, { fullPage: true, ms: 1500 });
    await size.click();
    await add.click();
    await d.getByTestId("aids-cart").getByText(/Nosní maska/).first().waitFor({ timeout: 10_000 });
    const rx = d.getByRole("button", { name: /Předepsat/ }).first();
    await snap(d, "deck", "pom-2", { cart: d.getByTestId("aids-cart"), rx, card }, { fullPage: true, ms: 800 });
    await rx.click();
    const warn = d.getByTestId("rx-warnings");
    await warn.waitFor({ timeout: 15_000 });
    const confirm = d.getByRole("button", { name: "Potvrdit výstrahy a předepsat" });
    await snap(d, "deck", "pom-3", { warn, cart: d.getByTestId("aids-cart") }, { fullPage: true, ms: 800 });
    for (const b of await warn.getByRole("checkbox").all()) await b.check();
    await snap(d, "deck", "pom-4", { warn, confirm }, { fullPage: true, ms: 500 });
    await confirm.click();
    await d.waitForTimeout(3000);
    const done = d.getByText(/Předepsáno|připraveno k vyzvednutí/i).first();
    await snap(d, "deck", "pom-5", { done, prev: d.getByText("Dřívější předpisy").first().locator("xpath=..") }, { fullPage: true, ms: 800 });
  },

  // Nový dotazník: Přehled → toast „Pacient odeslal dotazník“ → karta pacientky S001 → karta Dotazníky (porovnání odpovědí)
  async ddotaz() {
    const d = await (await ctx({ width: 1920, height: 1080 })).newPage();
    await login(d);
    await d.goto(`${BASE}/`);
    await d.waitForFunction(() => !document.body.innerText.includes("Načítám"), null, { timeout: 90_000 });
    await snap(d, "deck", "dq-1", {}, { ms: 2500 });
    // pacientka vyplní ESS na tabletu (stejné API jako tlačítko Předat tablet)
    const nurse = await (await ctx({ width: 1920, height: 1080 })).newPage();
    await login(nurse, "quick-sestra");
    await nurse.goto(`${BASE}/kiosk`);
    const r = await nurse.evaluate(async () => { // fetch ze stránky: jde přes proxy prohlížeče a s cookie přihlášení
      const res = await fetch("/api/v1/kiosk/sessions", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ patient_id: "S001", questionnaire: "ess" }) });
      return { ok: res.ok, status: res.status, body: res.ok ? await res.json() : null };
    });
    if (!r.ok) throw new Error(`kiosk session ${r.status}`);
    const { url } = r.body;
    const tab = await (await ctx({ width: 1180, height: 820 }, 1, { hasTouch: true })).newPage();
    await tab.goto(`${BASE}${url}`);
    await tab.getByRole("button", { name: "Začít" }).click();
    for (const a of [3, 2, 2, 2, 3, 1, 0, 2]) { await tab.getByRole("button", { name: /^\d/ }).nth(a).click(); await tab.waitForTimeout(350); }
    await tab.getByLabel("Výška (cm)").fill("168");
    await tab.getByLabel("Váha (kg)").fill("83");
    await tab.getByRole("button", { name: /Dál/ }).click();
    await tab.getByRole("button", { name: "Odeslat" }).click();
    await tab.getByRole("status").filter({ hasText: /Děkujeme|Skóre/ }).first().waitFor({ timeout: 20_000 });
    const toast = d.getByTestId("submission-toast").first();
    await d.bringToFront();
    await toast.waitFor({ timeout: 120_000 });
    const link = toast.getByRole("link").first();
    await snap(d, "deck", "dq-2", { toast, link }, { ms: 1500 });
    await link.click();
    await d.waitForURL(/pacienti\/S001/, { timeout: 20_000 });
    const qs = d.getByTestId("patient-questionnaires");
    await qs.waitFor({ timeout: 60_000 });
    await d.waitForFunction(() => !document.body.innerText.includes("Načítám"), null, { timeout: 60_000 }).catch(() => {});
    const card = qs.locator("xpath=ancestor::*[contains(@class,'rounded')][1]");
    await snap(d, "deck", "dq-3", { card, table: qs.locator("table").first(), head: d.getByRole("heading", { name: /Dotazníky/ }).first() }, { fullPage: true, ms: 2500 });
  },

  // Upozornění: worklist na Přehledu → S011 „Nepoužívá přístroj“ → detail pacientky
  async dworklist() {
    const d = await (await ctx({ width: 1920, height: 1080 })).newPage();
    await login(d);
    await d.goto(`${BASE}/`);
    await d.waitForFunction(() => !document.body.innerText.includes("Načítám"), null, { timeout: 90_000 });
    const head = d.getByRole("heading", { name: /Varování k vyřízení/ });
    await head.scrollIntoViewIfNeeded();
    const row = d.getByRole("button").filter({ hasText: /Kateřina Pokorná|S011/ }).filter({ hasText: /Nepoužívá/ }).first();
    const rowAlt = d.getByText(/Kateřina Pokorná/).first();
    await snap(d, "deck", "wl-1", { head, row, rowAlt, list: head.locator("xpath=ancestor::section[1]") }, { fullPage: true, ms: 1500 });
  },

  // Výsledky bez přepisu: po importu menu pacienta Vyšetření → Výsledkový list PSG
  async dvysledky() {
    const d = await (await ctx({ width: 1920, height: 1080 })).newPage();
    await login(d);
    await d.goto(`${BASE}/pacienti/S001`);
    const nav = d.getByTestId("patient-nav");
    await nav.waitFor({ timeout: 60_000 });
    await nav.getByRole("link", { name: "Vyšetření" }).click();
    const list = d.getByTestId("study-list");
    await list.getByText(/Polysomnografie/).first().waitFor({ timeout: 30_000 });
    const link = list.getByRole("listitem").filter({ hasText: "PSG" }).first().getByRole("link", { name: "Výsledkový list" });
    await snap(d, "deck", "vys-1", { link, list }, { ms: 1500 });
    await link.click();
    const psg = d.getByTestId("study-sheet-psg");
    await psg.getByText("Architektura spánku").first().waitFor({ timeout: 30_000 });
    await snap(d, "deck", "vys-2", {
      sheet: psg, arch: psg.getByText("Architektura spánku").first().locator("xpath=ancestor::*[self::table or self::section or self::div][2]"),
      title: psg.getByText(/Zpráva z polysomnografie/).first(),
    }, { fullPage: true, ms: 1500 });
  },

  // Složka pacienta: dokumenty z chatu i z přístrojů na jednom místě, text vytažený z PDF/skenu
  async dslozka() {
    const d = await (await ctx({ width: 1920, height: 1080 })).newPage();
    await login(d);
    await d.goto(`${BASE}/pacienti/S011/slozka`);
    const items = d.getByTestId("folder-items");
    await items.waitFor({ timeout: 60_000 });
    await items.getByText("navod-maska.pdf").first().waitFor({ timeout: 30_000 });
    const pdf = items.getByRole("listitem").filter({ hasText: "navod-maska.pdf" }).first();
    const photo = items.getByRole("listitem").filter({ hasText: /\.png|\.jpe?g|fotka/i }).first();
    await snap(d, "deck", "slo-1", { items, pdf, photo, head: d.getByRole("heading", { level: 1 }) }, { fullPage: true, ms: 1500 });
  },

  // Zprávy: pacientka pošle fotku masky, sestra odpoví s PDF návodem
  async dzpravy() {
    const ph = await (await ctx({ width: 390, height: 844 }, 3, { hasTouch: true, isMobile: true })).newPage();
    await ph.goto(`${BASE}/pacient/demo-S011`);
    await ph.getByRole("button", { name: /Už mám, skrýt/ }).click({ timeout: 8000 }).catch(() => {});
    await ph.getByTestId("app-messages").click();
    await ph.getByTestId("msg-new").click();
    await ph.getByTestId("msg-topic-maska").click();
    await ph.getByTestId("msg-text").fill("Maska mi tlačí na nose, posílám fotku.");
    await snap(ph, "deck", "zp-1", { send: ph.getByTestId("msg-send"), text: ph.getByTestId("msg-text") }, { ms: 800 });
    await ph.getByTestId("msg-send").click();
    await ph.getByTestId("msg-thread").waitFor({ timeout: 20_000 });
    await ph.getByTestId("msg-photo").setInputFiles(path.join(HERE, "../../tests/e2e/specs/fixtures-maska.png"));
    await ph.getByAltText("Poslaná fotka").first().waitFor({ timeout: 20_000 });
    await snap(ph, "deck", "zp-2", { photo: ph.getByAltText("Poslaná fotka").last(), thread: ph.getByTestId("msg-thread") }, { fullPage: true, ms: 1200 });

    const d = await (await ctx({ width: 1920, height: 1080 })).newPage();
    await login(d, "quick-sestra");
    await d.goto(`${BASE}/zpravy-pacientu?patient=S011`);
    const th = d.getByTestId("staff-threads").getByRole("button").filter({ hasText: "Maska a pomůcky" }).first();
    await th.waitFor({ timeout: 30_000 });
    await th.click();
    const photo = d.getByAltText("Fotka od pacienta").last();
    await photo.waitFor({ timeout: 20_000 });
    await photo.scrollIntoViewIfNeeded();
    await snap(d, "deck", "zp-3", { thread: d.getByTestId("staff-thread"), photo, reply: d.getByTestId("staff-reply") }, { ms: 1500 });
    await d.getByTestId("staff-reply").fill("Dobrý den, posílám návod, jak masku nastavit. Na kontrole ji vyměníme.");
    await d.getByTestId("staff-attach").setInputFiles({ name: "navod-maska.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n") });
    const pdf = d.getByTestId("staff-thread").getByText("navod-maska.pdf").last();
    await pdf.waitFor({ timeout: 20_000 });
    await pdf.scrollIntoViewIfNeeded();
    await snap(d, "deck", "zp-4", { thread: d.getByTestId("staff-thread"), pdf, photo }, { ms: 1500 });
  },

  // Kalendář: nová objednávka pro S011 → volný čas → Objednat → termín v kalendáři
  async dkalendar() {
    const d = await (await ctx({ width: 1920, height: 1080 })).newPage();
    await login(d, "quick-sestra");
    const meta = await (await d.request.get(`${BASE}/api/v1/appointments/meta`)).json();
    const t = new Date(meta.today); t.setDate(t.getDate() + 3);
    while (t.getDay() === 0 || t.getDay() === 6) t.setDate(t.getDate() + 1);
    const day = t.toISOString().slice(0, 10);
    await d.goto(`${BASE}/kalendar?novy=S011`);
    const dlg = d.getByRole("dialog", { name: "Nová objednávka" });
    await dlg.waitFor({ timeout: 30_000 });
    await dlg.getByLabel("Datum").fill(day);
    const times = dlg.getByRole("group", { name: "Volné časy" });
    await times.getByRole("button").first().waitFor({ timeout: 20_000 });
    const slot = times.getByRole("button").nth(2);
    await snap(d, "deck", "kal-1", { dlg, slot, times }, { ms: 1200 });
    await slot.click();
    const go = dlg.getByRole("button", { name: "Objednat", exact: true });
    await go.scrollIntoViewIfNeeded();
    await snap(d, "deck", "kal-2", { dlg, go, slot }, { ms: 600 });
    await go.click();
    const ok = d.getByRole("status").filter({ hasText: /objednán/i }).first();
    await ok.waitFor({ timeout: 20_000 });
    const appt = d.getByRole("region", { name: "Kalendář ambulance" }).getByRole("button", { name: /Kateřina Pokorná|S011/ }).first();
    await snap(d, "deck", "kal-3", { ok, appt }, { ms: 1500 });
  },

  // jen domovská obrazovka telefonu S011 s boxem upozornění „Přístroj jste nepoužíval(a)“
  async phone() {
    const ph = await (await ctx({ width: 390, height: 844 }, 3, { hasTouch: true, isMobile: true })).newPage();
    await ph.goto(`${BASE}/pacient/demo-S011`);
    await ph.getByRole("button", { name: /Už mám, skrýt/ }).click({ timeout: 8000 }).catch(() => {});
    const alert = ph.getByText("Přístroj jste nepoužíval(a)").first();
    await alert.waitFor({ timeout: 30_000 });
    await snap(ph, "home", "phone-home", {
      device: alert.locator("xpath=.."), title: alert, values: ph.getByTestId("app-values"), messages: ph.getByTestId("app-messages"),
    }, { fullPage: true, ms: 1500 });
  },

  // 6 · Výzkum: kohorta těžká OSA + srovnání s VoZP; podobní pacienti
  async research() {
    const d = await (await ctx({ width: 1920, height: 1080 })).newPage();
    await login(d);
    await d.goto(`${BASE}/vyzkum`);
    await snap(d, "research", "page", { filter: d.getByRole("button", { name: "Filtrovat" }) }, { ms: 1500 });
    await d.getByLabel("těžká").check().catch(() => d.getByText("těžká", { exact: true }).first().click());
    await d.getByRole("button", { name: "Filtrovat" }).click();
    await snap(d, "research", "filtered", {
      count: d.getByText(/Nalezeno pacientů/),
      vozp: d.getByText(/Srovnání centra s populací VoZP/).locator("xpath=.."),
    }, { fullPage: true, ms: 1500 });
    await d.goto(`${BASE}/pacienti/S001`);
    await d.getByText("Podobní pacienti").first().waitFor({ timeout: 60_000 });
    await snap(d, "research", "similar", {
      similar: d.getByText("Podobní pacienti").first().locator("xpath=ancestor::*[contains(@class,'rounded')][1]"),
    }, { fullPage: true, ms: 1500 });
  },
};

for (const [name, fn] of Object.entries(chapters)) {
  if (only && !only.includes(name)) continue;
  console.log(`▶ ${name}`);
  try { await fn(); } catch (e) { console.log(`  ✗ ${name}: ${String(e.message ?? e).split("\n")[0]}`); }
}
await browser.close();
