import { expect, test } from "@playwright/test";
import { newPageAs } from "./helpers";

// Složka pacienta: tabulka dotazníků s body za každou otázku na první pohled, klik na datum otevře detail.
test("dotazníky ve složce pacienta jdou rozkliknout", async ({ browser }) => {
  const page = await newPageAs(await browser.newContext(), "nurse");
  await page.goto("/pacienti/S011");
  const list = page.getByTestId("patient-questionnaires");
  await expect(list).toContainText("Četba vsedě", { timeout: 20_000 }); // body na první pohled, bez klikání
  await expect(list).toContainText("Celkem (z 24)");
  await page.waitForLoadState("networkidle");
  await list.locator("thead button").first().click();
  const d = page.getByTestId("questionnaire-detail");
  await expect(d).toContainText("Epworthská škála spavosti");
  await expect(d).toContainText("Četba vsedě");
  await expect(d.locator("tbody tr")).toHaveCount(8);
  await page.keyboard.press("Escape");
  await expect(d).toBeHidden();
});

// Tablet se nepřihlašuje: po spuštění si zařízení režim pamatuje a přihlašovací stránka ho do něj sama vrátí.
test("tablet bez hesla a pamatuje si režim", async ({ browser }) => {
  const tablet = await (await browser.newContext()).newPage();
  const name = `E2E pamet ${Date.now() % 100000}`;
  await tablet.goto("/prihlaseni");
  await tablet.waitForLoadState("networkidle");
  await tablet.getByTestId("login-tablet").check();
  await tablet.getByTestId("login-tablet-name").fill(name);
  await tablet.getByRole("button", { name: "Spustit tablet" }).click();
  await expect(tablet.getByTestId("tablet-title")).toHaveText(name, { timeout: 20_000 });
  await tablet.goto("/"); // bez přihlášení → přihlašovací stránka → zpět do režimu tablet
  await tablet.waitForURL(/\/tablet/, { timeout: 20_000 });
  await expect(tablet.getByTestId("tablet-title")).toHaveText(name);
});
