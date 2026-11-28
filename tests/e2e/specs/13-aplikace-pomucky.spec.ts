import { expect, test } from "@playwright/test";
import { newPageAs } from "./helpers";

// Mobilní aplikace pacienta (#64): hodnoty, žádost o pomůcky, sestra ji vyřídí, pacient vidí stav.
test("pacient na telefonu vidí hodnoty a požádá o pomůcky, sestra žádost připraví", async ({ browser }) => {
  const phone = await (await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })).newPage();
  await phone.goto("/aplikace/demo-S011");
  await phone.getByTestId("app-values").click();
  await expect(phone.getByRole("heading", { name: "Moje hodnoty" })).toBeVisible();
  await expect(phone.getByText("Zástavy dechu (AHI)")).toBeVisible();

  const note = `E2E ${Date.now() % 100000}`;
  await phone.goto("/aplikace/demo-S011/pomucky");
  await phone.getByTestId("aid-filtry").check();
  await phone.getByRole("textbox").fill(note);
  await phone.getByTestId("aid-send").click();
  await expect(phone.getByRole("status")).toContainText("poslali sestře");
  await expect(phone.getByTestId("aid-requests").locator("li").filter({ hasText: note })).toContainText("odesláno sestře");

  const nurse = await newPageAs(await browser.newContext(), "nurse");
  const item = nurse.getByTestId("aid-inbox").locator("li").filter({ hasText: note });
  await expect(item).toBeVisible({ timeout: 20_000 });
  await item.getByRole("button", { name: "Připraveno" }).click();

  await expect(async () => {
    await phone.reload();
    await expect(phone.getByTestId("aid-requests").locator("li").filter({ hasText: note })).toContainText("připraveno k vyzvednutí", { timeout: 2_000 });
  }).toPass({ timeout: 20_000 });
});
