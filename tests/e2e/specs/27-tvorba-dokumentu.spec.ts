import { expect, test } from "@playwright/test";
import { newPageAs } from "./helpers";

// Tvorba dokumentu: vložený blok zmizí z nabídky (po odebrání se vrátí), před uložením do záznamu je náhled.
test("tvorba dokumentu: vložené bloky zmizí z nabídky, náhled a uložení do FHIR", async ({ browser }) => {
  const doctor = await newPageAs(await browser.newContext(), "doctor");
  await doctor.goto("/pacienti/S011/dokument");
  const menu = doctor.getByRole("complementary", { name: "Údaje pacienta k vložení" });
  const diag = menu.getByRole("button", { name: /Diagnózy/ });
  await expect(diag).toBeVisible({ timeout: 20_000 });

  await diag.click();
  await expect(diag).toHaveCount(0); // vloženo → zmizí z levé nabídky
  await doctor.getByRole("button", { name: "Odebrat blok" }).first().click();
  await expect(menu.getByRole("button", { name: /Diagnózy/ })).toBeVisible(); // po odebrání se vrátí

  await menu.getByRole("button", { name: /Diagnózy/ }).click();
  await doctor.getByRole("button", { name: "Náhled a uložení" }).click();
  const dlg = doctor.getByTestId("doc-preview");
  await expect(dlg).toBeVisible();
  await expect(doctor.getByTestId("doc-preview-text")).toContainText("G47.3");
  await dlg.getByRole("button", { name: "Potvrdit a uložit do záznamu" }).click();
  await expect(dlg).toBeHidden();
  await expect(doctor.getByRole("status")).toContainText(/Uloženo/);
  await expect(doctor.getByText(/Uložené dokumenty/)).toBeVisible();
  await doctor.evaluate(() => localStorage.removeItem("sf-doc-S011"));
});

test("tvorba dokumentu: lékař nastaví období a podrobnost dat, neupravené bloky se přepočítají", async ({ browser }) => {
  const doctor = await newPageAs(await browser.newContext(), "doctor");
  await doctor.goto("/pacienti/S011/dokument");
  await doctor.evaluate(() => localStorage.removeItem("sf-doc-S011"));
  await doctor.reload();
  const menu = doctor.getByRole("complementary", { name: "Údaje pacienta k vložení" });
  await menu.getByRole("button", { name: /Data z přístroje/ }).click({ timeout: 20_000 });
  const block = doctor.getByRole("textbox", { name: /Text bloku Data z přístroje/ });
  await expect(block).toHaveValue(/Tlak medián/);
  await doctor.getByRole("radio", { name: "Stručně" }).click();
  await expect(block).not.toHaveValue(/Tlak medián/); // stručně: jen užívání a reziduální AHI
  await doctor.getByTestId("doc-options").getByRole("button", { name: "90 dní" }).click();
  await expect(doctor.getByRole("textbox", { name: /Text bloku Data z přístroje \(posledních 90/ })).toBeVisible();
  await doctor.evaluate(() => localStorage.removeItem("sf-doc-S011"));
});

test("tvorba dokumentu: nastavení před vložením, vlastní hloubka dat a nastavení každého bloku zvlášť", async ({ browser }) => {
  const doctor = await newPageAs(await browser.newContext(), "doctor");
  await doctor.goto("/pacienti/S011/dokument");
  await doctor.evaluate(() => localStorage.removeItem("sf-doc-S011"));
  await doctor.reload();
  const menu = doctor.getByRole("complementary", { name: "Údaje pacienta k vložení" });
  await expect(menu.getByRole("button", { name: /Užívání po nocích/ })).toBeVisible({ timeout: 20_000 });

  // před vložením: vlastní období 21 dní a vlastní počet 5 nocí v tabulce
  const item = menu.getByRole("listitem").filter({ hasText: "Užívání po nocích" });
  await item.getByRole("button", { name: "Nastavit data před vložením" }).click();
  await doctor.getByTestId("doc-draft-options-days").fill("21");
  await doctor.getByTestId("doc-draft-options-rows").fill("5");
  await doctor.getByRole("button", { name: "Vložit s tímto nastavením" }).click();
  const nights = doctor.getByRole("textbox", { name: /Text bloku Užívání po nocích \(posledních 5\)/ });
  await expect(nights).toBeVisible();
  expect((await nights.inputValue()).trim().split("\n").length).toBe(7); // nadpis tabulky + záhlaví + 5 nocí
  await expect(doctor.getByText(/21 dní · běžně · 5 položek \(vlastní\)/)).toBeVisible();

  // druhý blok se řídí výchozím nastavením; vlastní globální období 45 dní ho změní, první blok ne
  await menu.getByRole("button", { name: /Data z přístroje/ }).first().click();
  await doctor.getByTestId("doc-options-days").fill("45");
  await expect(doctor.getByRole("textbox", { name: /Text bloku Data z přístroje \(posledních 45/ })).toBeVisible();
  await expect(nights).toBeVisible(); // blok s vlastním nastavením zůstal na 5 nocích

  // nastavení vloženého bloku zvlášť: zpět na výchozí
  await doctor.getByRole("button", { name: "Nastavit data bloku" }).first().click();
  await doctor.getByTestId("doc-block-options").getByRole("button", { name: "Použít výchozí nastavení" }).click();
  await expect(doctor.getByRole("textbox", { name: /Text bloku Užívání po nocích \(posledních 14\)/ })).toBeVisible();
  await doctor.evaluate(() => localStorage.removeItem("sf-doc-S011"));
});
