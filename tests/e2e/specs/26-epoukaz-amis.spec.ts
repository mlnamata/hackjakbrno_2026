import { expect, test, type Page } from "@playwright/test";
import { newPageAs } from "./helpers";

/** Vystaví poukaz v editoru; výstrahy z kontroly objednávky potvrdí „Beru na vědomí“ (bez toho server nevystaví). */
async function issue(page: Page) {
  await page.getByRole("button", { name: "Uložit a vystavit" }).click();
  const warn = page.getByTestId("epk-warnings");
  const hasWarnings = await warn.waitFor({ state: "visible", timeout: 4000 }).then(() => true, () => false);
  if (hasWarnings) {
    for (const box of await warn.locator('input[type="checkbox"]').all()) await box.check();
    await page.getByRole("button", { name: "Uložit a vystavit" }).click();
  }
  await expect(page.getByRole("status").filter({ hasText: "Poukaz vystaven, číslo" })).toBeVisible({ timeout: 15_000 });
}

test("ePoukaz: editor jako v AMIS*HD, objednávka podle historie, schvalování pojišťovnou", async ({ browser }) => {
  const doc = await newPageAs(await browser.newContext({ viewport: { width: 1400, height: 1000 } }), "doctor");

  // 1) maska: velikost se uloží do poukazu
  await doc.goto("/pacienti/S012/epoukaz?novy=maska");
  await expect(doc.getByRole("heading", { name: "Hlavička poukazu" })).toBeVisible();
  for (const panel of ["Typ pomůcky", "Údaje pro zdravotní pojišťovnu", "Pacient", "Vystavil", "Blokace výdejny", "Souborové přílohy"]) {
    await expect(doc.getByRole("heading", { name: panel })).toBeVisible();
  }
  await expect(doc.getByTestId("epk-dg")).toHaveValue("G47.3");
  await doc.getByTestId("epk-size").selectOption("M");
  await issue(doc);
  await expect(doc.getByText("STAV EPOUKAZU")).toBeVisible();
  await expect(doc.getByTestId("epk-browser")).toContainText("SIM");

  // 2) nová objednávka zná minulou objednávku: velikost M a číslo poukazu
  await doc.goto("/pacienti/S012/objednavka");
  await expect(doc.getByTestId("order-last-maska")).toContainText("velikost M");
  await expect(doc.getByTestId("order-last-maska")).toContainText("ePoukaz SIM");
  await expect(doc.getByTestId("order-history")).toContainText("maska");

  // 3) přístroj podléhá schválení: Ke schválení → simulovaná pojišťovna → Schválený
  await doc.goto("/pacienti/S012/epoukaz?novy=pristroj");
  await expect(doc.getByTestId("epk-needs-approval")).toBeChecked();
  await issue(doc);
  await expect(doc.getByText("Ke schválení").first()).toBeVisible();
  await doc.getByRole("button", { name: "Pojišťovna převzala poukaz" }).click();
  await expect(doc.getByText("Převzato ZP").first()).toBeVisible();
  await doc.getByRole("button", { name: "Pojišťovna schválila" }).click();
  await expect(doc.getByText("Schválený").first()).toBeVisible();

  // 4) přehled všech poukazů
  await doc.goto("/epoukaz");
  await expect(doc.getByTestId("epk-overview")).toContainText("S012");
  await doc.getByRole("button", { name: "Načíst změny" }).click();
  await expect(doc.getByRole("status")).toBeVisible();
});

test("ePoukaz: povinná pole se hlídají a sestra k modulu smí", async ({ browser }) => {
  const nurse = await newPageAs(await browser.newContext({ viewport: { width: 1400, height: 1000 } }), "nurse");
  await nurse.goto("/pacienti/S013/epoukaz?novy=maska");
  await nurse.getByTestId("epk-dg").fill("");
  await nurse.getByRole("button", { name: "Uložit", exact: true }).click();
  await expect(nurse.getByRole("alert").filter({ hasText: "Formulář obsahuje tyto chyby" })).toContainText("Diagnóza je povinná");
  await nurse.goto("/epoukaz");
  await expect(nurse.getByRole("heading", { name: "ePoukaz přehled" })).toBeVisible();
});
