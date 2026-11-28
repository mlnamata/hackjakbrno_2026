import { expect, test } from "@playwright/test";
import { newPageAs } from "./helpers";

// #68: sestra v detailu pacienta zobrazí QR kód aplikace, pacient odkaz otevře; nový odkaz zneplatní starý.
test("QR kód aplikace pro pacienta: odkaz funguje, vydání nového ho zneplatní", async ({ browser }) => {
  const nurse = await newPageAs(await browser.newContext(), "nurse");
  await nurse.goto("/pacienti/S002");
  await nurse.waitForLoadState("networkidle"); // klikat až po hydrataci
  await nurse.getByRole("button", { name: "Zobrazit QR kód pro pacienta" }).click();
  const sheet = nurse.getByTestId("patient-app-sheet");
  await expect(sheet.getByRole("img", { name: /QR kód aplikace/ })).toBeVisible({ timeout: 15_000 });
  const url = (await nurse.getByTestId("patient-app-url").innerText()).trim();
  expect(url).toMatch(/\/aplikace\/[A-Za-z0-9_-]{10,}$/);

  const phone = await (await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true })).newPage();
  await phone.goto(url);
  await expect(phone.getByRole("heading", { name: "Vaše terapie" })).toBeVisible({ timeout: 15_000 });
  await expect(phone.getByTestId("install-hint")).toBeVisible();

  await sheet.getByRole("button", { name: "Vydat nový odkaz" }).click();
  await sheet.getByRole("button", { name: "Ano, vydat nový" }).click();
  await expect(nurse.getByTestId("patient-app-url")).not.toHaveText(url);
  await phone.reload();
  await expect(phone.getByText("Odkaz není platný")).toBeVisible();
});
