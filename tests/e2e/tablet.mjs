// E2E test tabletu a dotazníku (iPad, QR na telefonu, pacientská aplikace). Bez závislostí kromě `playwright`.
//   node tests/e2e/tablet.mjs                         lokálně (web na :3000 s BACKEND_URL na běžící backend)
//   E2E_BASE_URL=https://….vercel.app NURSE_PASSWORD=… node tests/e2e/tablet.mjs
// Heslo sestry: NURSE_PASSWORD (výchozí „sestra“ pro lokální .env.local). Bez přihlášení (auth vypnutá) to projde taky.
// Snímky obrazovky: E2E_SHOTS=adresář (volitelně).
import { createRequire } from "node:module";

// require (ne import), aby se našla i globálně nainstalovaná knihovna playwright (NODE_PATH)
const { chromium, devices } = createRequire(import.meta.url)("playwright");

const BASE = (process.env.E2E_BASE_URL ?? "http://localhost:3000").replace(/\/+$/, "");
const NURSE = process.env.NURSE_PASSWORD ?? "sestra";
const SHOTS = process.env.E2E_SHOTS;
const IPAD = { viewport: { width: 820, height: 1180 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 };
const IPAD_LANDSCAPE = { ...IPAD, viewport: { width: 1180, height: 820 } };

let failed = 0;
async function step(name, fn) {
  const t = Date.now();
  try {
    await fn();
    console.log(`  ✓ ${name} (${Date.now() - t} ms)`);
  } catch (e) {
    failed++;
    console.log(`  ✗ ${name}\n    ${String(e.message ?? e).split("\n")[0]}`);
  }
}
const assert = (cond, msg) => { if (!cond) throw new Error(msg); };
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }); };

async function loginNurse(page) {
  await page.goto(`${BASE}/prihlaseni`);
  if (!page.url().includes("/prihlaseni")) return; // přihlášení vypnuté
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Přihlašovací jméno").fill(process.env.NURSE_USER ?? "sestra");
  await page.locator("input[type=password]").fill(NURSE);
  await page.getByRole("button", { name: "Přihlásit", exact: true }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/prihlaseni"));
}

async function answerAll(page, values) {
  for (let i = 0; i < 8; i++) {
    await page.getByText(`Otázka ${i + 1} z 8`).waitFor();
    await page.getByTestId(`ess-answer-${values[i]}`).click();
  }
}

const browser = await chromium.launch();
console.log(`Tablet E2E proti ${BASE}`);

// 1) Sestra předá zamčený tablet (na výšku), pacient vyplní, sestra odemkne
{
  const ctx = await browser.newContext(IPAD);
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  let patient = "";
  await step("přihlášení sestry a kiosk", async () => {
    await loginNurse(page);
    await page.goto(`${BASE}/kiosk`);
    await page.locator("select option").nth(1).waitFor({ state: "attached" });
    patient = (await page.locator("select").inputValue()) || "";
    assert(/^S\d+/.test(patient), `pacient v seznamu chybí (${patient})`);
  });
  await step("předání tabletu → úvod dotazníku", async () => {
    await page.getByRole("button", { name: "Předat tablet pacientovi" }).click();
    await page.waitForURL(/\/dotaznik\/[^/]+\?predani=1/);
    await page.getByTestId("tablet-intro").waitFor();
    assert((await page.getByTestId("tablet-intro").innerText()).includes(patient), "na úvodu chybí pseudonym pacienta");
    await shot(page, "tablet-intro");
  });
  await step("8 otázek po jedné, dvojí klepnutí nepřeskočí otázku", async () => {
    await page.getByRole("button", { name: "Začít" }).click();
    await page.getByTestId("ess-answer-2").click();
    await page.getByTestId("ess-answer-2").click({ timeout: 1000 }).catch(() => {});
    await page.getByText("Otázka 2 z 8").waitFor();
    await page.waitForTimeout(400);
    assert(await page.getByText("Otázka 2 z 8").isVisible(), "dvojí klepnutí přeskočilo otázku");
    for (let i = 1; i < 8; i++) {
      await page.getByText(`Otázka ${i + 1} z 8`).waitFor();
      await page.getByTestId(`ess-answer-${i % 4}`).click();
    }
    await page.getByTestId("tablet-body").waitFor();
  });
  await step("výška a váha: validace rozsahu a BMI s desetinnou čárkou", async () => {
    await page.getByTestId("tablet-h").fill("300");
    assert(await page.getByRole("button", { name: /Dál/ }).isDisabled(), "výška 300 cm prošla");
    await page.getByTestId("tablet-h").fill("180");
    await page.getByTestId("tablet-w").fill("101,2");
    const bmi = await page.getByTestId("tablet-bmi").innerText();
    assert(bmi === "31,2", `BMI ${bmi} místo 31,2`);
    await page.getByRole("button", { name: /Dál/ }).click();
  });
  await step("úprava odpovědi z rekapitulace se vrátí na rekapitulaci", async () => {
    await page.getByTestId("tablet-review").waitFor();
    await page.getByTestId("tablet-review").locator("li button").nth(2).click();
    await page.getByTestId("ess-answer-0").click();
    await page.getByTestId("tablet-review").waitFor();
    await shot(page, "tablet-review");
  });
  await step("odeslání → skóre ESS (2+1+0+3+0+1+2+3 = 12)", async () => {
    await page.getByTestId("tablet-submit").click();
    await page.getByTestId("tablet-done").waitFor();
    const score = await page.getByTestId("tablet-score").innerText();
    assert(score === "12", `skóre ${score} místo 12`);
    await shot(page, "tablet-done");
  });
  await step("Hotovo → zamčeno, Zpět v prohlížeči nevyvede ven", async () => {
    await page.getByRole("button", { name: "Hotovo" }).click();
    await page.getByTestId("tablet-locked").waitFor();
    await page.goBack().catch(() => {});
    await page.waitForTimeout(400);
    assert(page.url().includes("/dotaznik/"), `Zpět vyvedlo na ${page.url()}`);
  });
  await step("odemčení: špatné heslo odmítne, správné vrátí do kiosku", async () => {
    await page.getByTestId("tablet-staff").click();
    const pw = page.getByTestId("tablet-unlock").locator("input[type=password]");
    if (await pw.count()) {
      await pw.fill("urcite-spatne-heslo");
      await page.getByRole("button", { name: "Odemknout" }).click();
      await page.getByTestId("tablet-unlock").getByRole("alert").waitFor();
      await pw.fill(NURSE);
    }
    await page.getByRole("button", { name: "Odemknout" }).click();
    await page.waitForURL(/\/kiosk\?hotovo=1/);
  });
  await step("odpověď je v přehledu odeslaných dotazníků", async () => {
    await page.getByText("ESS 12").first().waitFor({ timeout: 10_000 });
  });
  await step("bez chyb v konzoli stránky", async () => assert(errors.length === 0, errors.join("; ")));
  await ctx.close();
}

// 2) Výpadek sítě na tabletu (na šířku): odpovědi se uloží a odešlou po obnovení spojení
{
  const ctx = await browser.newContext(IPAD_LANDSCAPE);
  const page = await ctx.newPage();
  await step("offline fronta: uložit bez sítě, odeslat po obnovení", async () => {
    await loginNurse(page);
    await page.goto(`${BASE}/kiosk`);
    await page.locator("select option").nth(1).waitFor({ state: "attached" });
    await page.getByRole("button", { name: "Předat tablet pacientovi" }).click();
    await page.getByTestId("tablet-intro").waitFor();
    await page.getByRole("button", { name: "Začít" }).click();
    await answerAll(page, [3, 3, 3, 3, 3, 3, 3, 3]);
    await page.getByRole("button", { name: /Přeskočit/ }).click();
    await ctx.setOffline(true);
    await page.getByTestId("tablet-submit").click();
    await page.getByText("Odpovědi jsou uložené v tabletu").waitFor();
    assert(await page.getByTestId("tablet-offline").isVisible(), "chybí upozornění na výpadek");
    await shot(page, "tablet-offline");
    await ctx.setOffline(false);
    await page.evaluate(() => window.dispatchEvent(new Event("online")));
    await page.waitForFunction(() => !localStorage.getItem("sf-queue"), null, { timeout: 15_000 });
  });
  await ctx.close();
}

// 3) QR na telefon: jednorázový odkaz, kiosk pozná vyplnění
{
  const ctx = await browser.newContext(IPAD);
  const page = await ctx.newPage();
  const phoneCtx = await browser.newContext({ ...devices["iPhone 13"] });
  const phone = await phoneCtx.newPage();
  let url = "";
  await step("QR kód pro telefon", async () => {
    await loginNurse(page);
    await page.goto(`${BASE}/kiosk`);
    await page.locator("select option").nth(1).waitFor({ state: "attached" });
    await page.getByRole("button", { name: "QR kód pro telefon" }).click();
    await page.getByText("Čekám na odpovědi").waitFor();
    url = (await page.locator("p.font-mono").innerText()).trim();
    assert(/\/dotaznik\/[\w-]+$/.test(url), `neplatná URL ${url}`);
  });
  await step("telefon vyplní, kiosk ukáže „Pacient odeslal odpovědi“", async () => {
    await phone.goto(url);
    await phone.getByRole("button", { name: "Začít" }).click();
    await answerAll(phone, [1, 1, 1, 1, 1, 1, 1, 1]);
    await phone.getByRole("button", { name: /Přeskočit/ }).click();
    await phone.getByTestId("tablet-submit").click();
    await phone.getByTestId("tablet-done").waitFor();
    await page.getByText("Pacient odeslal odpovědi").waitFor({ timeout: 15_000 });
  });
  await step("použitý odkaz už nejde otevřít, neplatný taky ne", async () => {
    await phone.reload();
    await phone.getByTestId("tablet-error").waitFor();
    await phone.goto(`${BASE}/dotaznik/neexistujici-token`);
    await phone.getByTestId("tablet-error").waitFor();
  });
  await ctx.close();
  await phoneCtx.close();
}

// 4) Pacientská aplikace: dotazník před kontrolou patří pacientovi z aplikace, ne demo pacientovi
{
  const ctx = await browser.newContext({ ...devices["iPhone 13"] });
  const page = await ctx.newPage();
  await step("aplikace pacienta nabízí dotazník před kontrolou", async () => {
    // předkontrolní dotazník (#52), u tokenů mimo okno kontroly tlačítko ESS (relace patří pacientovi z aplikace)
    await page.goto(`${BASE}/aplikace/demo-S011`);
    await page.getByText("Další kontrola").waitFor();
    const offer = page.getByTestId("app-ess").or(page.getByRole("link", { name: /dotazník před kontrolou|Změnit odpovědi/ }));
    await offer.first().waitFor({ timeout: 10_000 });
  });
  await ctx.close();
}

await browser.close();
console.log(failed ? `\n${failed} kroků selhalo` : "\nVše prošlo");
process.exit(failed ? 1 : 0);
