import { expect, test } from "@playwright/test";
import { newPageAs } from "./helpers";

// docs/28 §F4: pacient označí „Jsem nemocný/á“, noci se nepočítají do plnění plánu, lékař to vidí, pacient se uzdraví.
test("pacient označí nemoc, omluvené noci vidí lékař, pak Už jsem zdravý/á", async ({ browser }) => {
  const doctor = await newPageAs(await browser.newContext(), "doctor");
  const app = await (await doctor.request.get("/api/v1/patients/S012/app")).json();
  const phone = await (await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })).newPage();
  await phone.goto(app.url);
  const open = phone.getByTestId("sick-open");
  if (await open.isVisible().catch(() => false)) await open.getByRole("button", { name: "Už jsem zdravý/á" }).click();
  await phone.getByTestId("app-sick").click();
  await expect(phone.getByTestId("diary-nemoc")).toHaveAttribute("aria-pressed", "true"); // předvybraná nemoc
  const from = await phone.locator('input[type=date]').first().getAttribute("min");
  await phone.locator('input[type=date]').first().fill(from!); // nejdál 7 dní zpět
  await phone.getByTestId("diary-save").click();
  await expect(phone.getByRole("status")).toContainText("nepočítají");

  await phone.goto(app.url);
  await expect(phone.getByTestId("sick-open")).toBeVisible({ timeout: 15_000 });
  await doctor.goto("/pacienti/S012");
  await expect(doctor.getByTestId("excused-nights")).toBeVisible({ timeout: 20_000 });

  await phone.getByTestId("sick-open").getByRole("button", { name: "Už jsem zdravý/á" }).click();
  await expect(phone.getByTestId("app-sick")).toBeVisible({ timeout: 15_000 });
});
