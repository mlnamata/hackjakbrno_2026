import { expect, test } from "@playwright/test";
import { fillEss, kioskPick, newPageAs } from "./helpers";

// Režim tablet (issue #59, docs/24 §8): tablet se nastaví v Nastavení, čeká, personál mu z jiného zařízení
// pošle dotazník, tablet ho sám otevře a po vyplnění se vrátí do čekání.
test("tablet z Nastavení: personál otevře dotazník na tabletu, po vyplnění se tablet vrátí do čekání", async ({ browser }) => {
  test.setTimeout(90_000);
  const name = `E2E tablet ${Date.now() % 100000}`;
  const tablet = await newPageAs(await browser.newContext({ viewport: { width: 1180, height: 820 }, hasTouch: true }), "doctor");
  await tablet.goto("/nastaveni#tablet");
  await tablet.waitForLoadState("networkidle"); // vyplnit až po hydrataci
  await tablet.getByTestId("settings-tablet-name").fill(name);
  await tablet.getByRole("button", { name: "Přepnout do režimu tablet" }).click();
  await expect(tablet.getByTestId("tablet-title")).toHaveText(name, { timeout: 20_000 });

  const nurse = await newPageAs(await browser.newContext(), "nurse");
  await kioskPick(nurse, "S002", "Předat tablet");
  await expect(nurse.getByTestId("setup-tablet")).toBeVisible(); // sestra nemá Nastavení, tablet nastaví odsud (docs/24 §8)
  const card = nurse.getByTestId("tablet-list").locator("li").filter({ hasText: name });
  await expect(card).toBeVisible({ timeout: 20_000 });
  await card.getByRole("button", { name: "Otevřít na tomto tabletu" }).click();
  await expect(nurse.getByRole("status").filter({ hasText: name })).toBeVisible();

  await tablet.waitForURL(/\/dotaznik\/[^/?]+\?.*tablet=1/, { timeout: 20_000 });
  await fillEss(tablet, 1);
  await expect(tablet.getByTestId("tablet-done")).toBeVisible({ timeout: 20_000 });
  await tablet.getByRole("button", { name: "Hotovo" }).click();
  await tablet.waitForURL(/\/tablet$/, { timeout: 15_000 });
  await expect(tablet.getByTestId("tablet-title")).toHaveText(name);
});

test("stejný název = jeden tablet; nedostupný tablet nejde použít a dá se odebrat", async ({ browser }) => {
  test.setTimeout(90_000);
  const doctor = await newPageAs(await browser.newContext(), "doctor");
  const name = `E2E offline ${Date.now() % 100000}`;
  const a = await (await doctor.request.post("/api/v1/kiosk/tablets/register", { data: { name } })).json();
  const b = await (await doctor.request.post("/api/v1/kiosk/tablets/register", { data: { name: `  ${name.toLowerCase()} ` } })).json();
  expect(b.id).toBe(a.id);
  const list = await (await doctor.request.get("/api/v1/kiosk/tablets")).json();
  expect(list.filter((t: { name: string }) => t.name.toLowerCase() === name.toLowerCase())).toHaveLength(1);

  // tablet se nehlásí: po 20 s je nedostupný (backend TABLET_ONLINE_S)
  await doctor.waitForTimeout(21_000);
  const open = await doctor.request.post(`/api/v1/kiosk/tablets/${a.id}/open`, { data: { patient_id: "demo" } });
  expect(open.status()).toBe(409);

  await kioskPick(doctor, "S002", "Předat tablet");
  const card = doctor.getByTestId("tablet-list").locator("li").filter({ hasText: name });
  await expect(card).toContainText("nedostupný", { timeout: 20_000 });
  await expect(card.getByRole("button", { name: "Otevřít na tomto tabletu" })).toBeDisabled();
  await card.getByRole("button", { name: "Odebrat" }).click();
  await expect(card).toHaveCount(0, { timeout: 10_000 });
});
