import { expect, test } from "@playwright/test";
import { newPageAs } from "./helpers";

// #66: předčítání otázek na tabletu, poradce při úniku z masky, souhlas se SMS na tabletu.
test("tablet umí přečíst otázku nahlas (čeština)", async ({ browser }) => {
  const nurse = await newPageAs(await browser.newContext(), "nurse");
  const r = await nurse.request.post("/api/v1/kiosk/sessions", { data: { patient_id: "S002", questionnaire: "ess" } });
  const { url } = await r.json();

  const ctx = await browser.newContext({ viewport: { width: 820, height: 1100 }, hasTouch: true });
  const tablet = await ctx.newPage();
  await tablet.addInitScript(() => {  // deterministický hlas: zachytí, co a jakým jazykem se čte
    (window as unknown as { spoken: { text: string; lang: string }[] }).spoken = [];
    class Utter { text: string; lang = ""; rate = 1; voice = null; onend: (() => void) | null = null; onerror: (() => void) | null = null; constructor(t: string) { this.text = t; } }
    (window as unknown as { SpeechSynthesisUtterance: unknown }).SpeechSynthesisUtterance = Utter;
    Object.defineProperty(window, "speechSynthesis", { configurable: true, value: {
      cancel() {}, getVoices: () => [], speak(u: Utter) { (window as unknown as { spoken: unknown[] }).spoken.push({ text: u.text, lang: u.lang }); } } });
  });
  await tablet.goto(url);
  await tablet.getByRole("button", { name: "Začít" }).click();
  await expect(tablet.getByTestId("read-aloud")).toBeVisible({ timeout: 15_000 });
  await tablet.getByTestId("read-aloud").click();
  const spoken = await tablet.evaluate(() => (window as unknown as { spoken: { text: string; lang: string }[] }).spoken);
  expect(spoken[0].lang).toBe("cs-CZ");
  expect(spoken[0].text).toContain("Jak je pravděpodobné");
  await expect(tablet.getByTestId("read-aloud")).toContainText("Zastavit");
});

test("pacient s vysokým únikem dostane poradce a může požádat o konzultaci masky", async ({ browser }) => {
  const phone = await (await browser.newContext({ viewport: { width: 390, height: 800 }, hasTouch: true })).newPage();
  await phone.goto("/aplikace/demo-S016/hodnoty");  // únik 30 l/min nad cílem
  await expect(phone.getByTestId("leak-advisor")).toContainText("Maska vám uniká");
  await phone.getByTestId("leak-consult").click();
  await expect(phone.getByTestId("leak-advisor")).toContainText("Sestra se vám ozve");
  const ok = await (await browser.newContext()).newPage();
  await ok.goto("/aplikace/demo-S012/hodnoty");  // únik v normě: poradce se neukáže
  await expect(ok.getByRole("heading", { name: "Moje hodnoty" })).toBeVisible();
  await expect(ok.getByTestId("leak-advisor")).toHaveCount(0);
});
