import { expect, test } from "@playwright/test";
import { newPageAs } from "./helpers";

test("pacient vyplní dotazník před kontrolou, vybere komponenty, lékař ho vidí", async ({ browser }) => {
  const phone = await (await browser.newContext({ viewport: { width: 390, height: 800 }, hasTouch: true })).newPage();
  await phone.goto("/aplikace/demo-S002");
  await phone.getByRole("link", { name: /Vyplnit dotazník před kontrolou|Změnit odpovědi/ }).click();
  await phone.waitForURL(/pred-kontrolou/);

  const groups = phone.locator("fieldset");
  await expect(groups.first()).toBeVisible();
  expect(await groups.count()).toBe(8);
  for (let i = 0; i < (await groups.count()); i++) await groups.nth(i).locator("label").nth(1).click();
  await phone.getByLabel("sucho v ústech nebo nose").check();
  await phone.getByLabel("filtry").check();
  await phone.getByLabel("zvlhčovač").check();
  await phone.getByRole("button", { name: "Odeslat ambulanci" }).click();
  await expect(phone.getByRole("status")).toContainText("Dotazník jsme odeslali ambulanci");
  await expect(phone.getByRole("status")).toContainText("filtry, zvlhčovač");

  const doctor = await newPageAs(await browser.newContext(), "doctor");
  await doctor.goto("/");
  await expect(doctor.locator("main li").filter({ hasText: "Před kontrolou" }).first()).toBeVisible({ timeout: 20_000 });
});
