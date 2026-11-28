import { expect, test } from "@playwright/test";
import { fillEss, newPageAs } from "./helpers";

test("pacient vyplní dotazník na telefonu, lékař ho vidí v přehledu", async ({ browser }) => {
  const phone = await (await browser.newContext({ viewport: { width: 390, height: 780 }, hasTouch: true })).newPage();
  await phone.goto("/dotaznik");
  await fillEss(phone, 1);
  await expect(phone.getByRole("status")).toContainText("Skóre spavosti 8 z 24");

  const doctor = await newPageAs(await browser.newContext(), "doctor");
  await doctor.goto("/");
  await expect(doctor.getByRole("heading", { name: /Nové dotazníky/ })).toBeVisible();
  await expect(doctor.getByText(/ESS 8 ·/).first()).toBeVisible({ timeout: 20_000 });
});
