import { expect, test } from "@playwright/test";
import { newPageAs } from "./helpers";

// Vyhledání pacienta (Alt+P): lokální registr podle příjmení / RČ, kmenový registr (NIS) podle RČ.
// Výsledky smí ukázat jen pseudonym a masku, nikdy jméno ani celé RČ.
test("Alt+P otevře vyhledání, najde pacienta podle RČ i příjmení a otevře detail", async ({ browser }) => {
  const page = await newPageAs(await browser.newContext(), "nurse");
  await page.getByTestId("open-patient-search").click();
  const dlg = page.getByTestId("patient-search");
  await expect(dlg).toBeVisible();
  await expect(page.getByTestId("ps-results").locator("tr")).not.toHaveCount(1, { timeout: 15_000 }); // pacienti z databáze hned po otevření
  await expect(page.getByTestId("ps-results")).toContainText("S001");

  await dlg.getByLabel("Příjmení").fill("hruba");
  await dlg.getByRole("button", { name: "Hledat", exact: true }).click();
  const rows = page.getByTestId("ps-results");
  await expect(rows).toContainText("S001");
  await expect(rows).toContainText("545301/****");
  await expect(rows).not.toContainText("Hrubá");
  await expect(rows).not.toContainText("4170");

  await dlg.getByRole("button", { name: "Vymazat kritéria" }).click();
  await page.getByTestId("ps-quick").fill("5453014170");
  await page.keyboard.press("Enter");
  await rows.getByText("S001").click();
  await page.waitForURL(/\/pacienti\/S001/);

  await page.keyboard.press("Escape");
  await page.keyboard.press("Alt+KeyP");
  await expect(dlg).toBeVisible();
  await dlg.getByRole("tab", { name: "Kmenový registr" }).click();
  await page.getByTestId("ps-nis-rc").fill("545301/4170");
  await page.keyboard.press("Enter");
  await expect(rows).toContainText("S001", { timeout: 15_000 });
  await page.keyboard.press("Escape");
  await expect(dlg).toBeHidden();
});
