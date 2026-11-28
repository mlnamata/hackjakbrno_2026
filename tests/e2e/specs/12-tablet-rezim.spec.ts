import { expect, test } from "@playwright/test";
import { NURSE_PW, fillEss, newPageAs } from "./helpers";

// Režim tablet: tablet se při přihlášení pojmenuje, personál na jiném zařízení vybere tablet a dotazník se na něm otevře sám.
test("tablet se přihlásí pod názvem, personál mu pošle dotazník, po vyplnění se vrátí do čekání", async ({ browser }) => {
  const name = `E2E tablet ${Date.now() % 100000}`;

  const tablet = await (await browser.newContext({ viewport: { width: 1024, height: 768 }, hasTouch: true })).newPage();
  await tablet.goto("/prihlaseni");
  await tablet.getByRole("button", { name: "Sestra" }).click();
  await tablet.getByTestId("login-tablet").check();
  await tablet.getByTestId("login-tablet-name").fill(name);
  await tablet.getByLabel("Heslo").fill(NURSE_PW);
  await tablet.getByRole("button", { name: "Přihlásit tablet" }).click();
  await tablet.waitForURL(/\/tablet/);
  await expect(tablet.getByTestId("tablet-title")).toHaveText(name);

  const staff = await newPageAs(await browser.newContext(), "nurse");
  await staff.goto("/kiosk");
  await expect(staff.locator("select option").first()).toBeAttached({ timeout: 20_000 });
  await staff.locator("select").selectOption("S002");
  const card = staff.getByTestId("tablet-list").locator("li").filter({ hasText: name });
  await expect(card).toContainText("připraven", { timeout: 20_000 });
  await card.getByRole("button", { name: "Otevřít na tomto tabletu" }).click();
  await expect(staff.getByRole("status").filter({ hasText: name })).toBeVisible();

  await tablet.waitForURL(/\/dotaznik\/.+predani=1.+tablet=1|\/dotaznik\/.+tablet=1/, { timeout: 15_000 });
  await fillEss(tablet, 1);
  await expect(tablet.getByRole("status")).toContainText("Děkujeme");
  await tablet.waitForURL(/\/tablet$/, { timeout: 40_000 }); // po „Děkujeme“ se vrátí do čekání

  await expect(card).toHaveCount(1); // stejný název = jeden tablet, žádné duplicity
});
