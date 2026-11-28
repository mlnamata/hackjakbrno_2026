import { expect, test } from "@playwright/test";
import { fillEss, kioskPick, newPageAs } from "./helpers";

// Požadavek ambulance: tablet se zapíná na přihlašovací stránce, bez hesla („Toto zařízení je tablet“ + název).
// Tablet si to pamatuje, personál mu z jiného zařízení pošle dotazník, po vyplnění se tablet vrátí do čekání.
test("tablet z přihlašovací stránky bez hesla: čeká, dostane dotazník, vrátí se do čekání", async ({ browser }) => {
  test.setTimeout(90_000);
  const name = `E2E login tablet ${Date.now() % 100000}`;
  const tablet = await (await browser.newContext({ viewport: { width: 1024, height: 768 }, hasTouch: true })).newPage();
  await tablet.goto("/prihlaseni");
  await tablet.waitForLoadState("networkidle");
  await tablet.getByTestId("login-tablet").check();
  await expect(tablet.getByLabel("Heslo")).toHaveCount(0); // heslo se pro tablet nezadává
  await tablet.getByTestId("login-tablet-name").fill(name);
  await tablet.getByRole("button", { name: "Spustit tablet" }).click();
  await expect(tablet.getByTestId("tablet-title")).toHaveText(name, { timeout: 20_000 });

  await tablet.goto("/prihlaseni"); // zapamatováno: přihlašovací stránka ho vrátí do čekání
  await expect(tablet.getByTestId("tablet-title")).toHaveText(name, { timeout: 20_000 });

  const nurse = await newPageAs(await browser.newContext(), "nurse");
  await kioskPick(nurse, "S002", "Předat tablet");
  const card = nurse.getByTestId("tablet-list").locator("li").filter({ hasText: name });
  await expect(card).toContainText("připraven", { timeout: 20_000 });
  await card.getByRole("button", { name: "Otevřít na tomto tabletu" }).click();

  await tablet.waitForURL(/\/dotaznik\/[^/?]+\?.*tablet=1/, { timeout: 20_000 });
  await fillEss(tablet, 1);
  await tablet.waitForURL(/\/tablet/, { timeout: 40_000 });
  await expect(tablet.getByTestId("tablet-title")).toHaveText(name);
});
