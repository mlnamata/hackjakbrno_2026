import { expect, test } from "@playwright/test";
import { NURSE_PW, fillEss, newPageAs } from "./helpers";

test("sestra předá tablet, pacient vyplní, tlačítko Zpět ho nevyvede, odemkne ji jen heslo", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 1024, height: 768 }, hasTouch: true });
  const nurse = await newPageAs(ctx, "nurse");
  await nurse.goto("/kiosk");
  await expect(nurse.locator("select option").first()).toBeAttached({ timeout: 20_000 });
  await nurse.locator("select").selectOption("S002");
  await nurse.getByRole("button", { name: "Předat tablet pacientovi" }).click();
  await nurse.waitForURL(/\/dotaznik\/.+predani=1/);

  await fillEss(nurse, 1);
  await expect(nurse.getByRole("status")).toContainText("Děkujeme");

  for (let i = 0; i < 3; i++) { await nurse.goBack().catch(() => undefined); await nurse.waitForTimeout(300); }
  expect(nurse.url()).toContain("/dotaznik/");

  await nurse.getByRole("button", { name: "Pro personál" }).click();
  const dialog = nurse.getByRole("dialog");
  test.skip(NURSE_PW === "x", "bez NURSE_PASSWORD (vypnuté přihlášení) se heslo neověřuje");
  await dialog.getByLabel("Heslo").fill("spatne-heslo");
  await dialog.getByRole("button", { name: "Odemknout" }).click();
  await expect(dialog.getByRole("alert")).toContainText("nesouhlasí");
  await dialog.getByLabel("Heslo").fill(NURSE_PW);
  await dialog.getByRole("button", { name: "Odemknout" }).click();
  await nurse.waitForURL(/\/kiosk\?hotovo=1/);
  await expect(nurse.locator("main ul.divide-y li").filter({ hasText: /S002 · muž/ }).first()).toBeVisible({ timeout: 20_000 });
});

test("použitý odkaz už nejde použít", async ({ browser, request }) => {
  const nurse = await newPageAs(await browser.newContext(), "nurse");
  const r = await nurse.request.post("/api/v1/kiosk/sessions", { data: { patient_id: "S002", questionnaire: "ess" } });
  expect(r.ok()).toBeTruthy();
  const { url } = await r.json();
  const answers = Object.fromEntries(Array.from({ length: 8 }, (_, i) => [`ess-${i + 1}`, 1]));
  expect((await request.post(`/api/v1${url.replace("/dotaznik", "/kiosk/sessions")}/submit`, { data: { answers } })).ok()).toBeTruthy();
  const again = await browser.newPage();
  await again.goto(url);
  await expect(again.locator("main [role=alert]")).toContainText("už byl použit");
});
