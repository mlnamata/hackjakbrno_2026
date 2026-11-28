import { expect, test } from "@playwright/test";
import { fillEss } from "./helpers";

test("výpadek sítě při vyplňování: odpovědi se uloží v tabletu a po obnovení spojení odejdou", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 820, height: 1180 }, hasTouch: true });
  const page = await ctx.newPage();
  await page.goto("/dotaznik");
  await page.getByRole("button", { name: "Začít" }).waitFor();
  await ctx.setOffline(true);
  await fillEss(page, 2);
  await expect(page.getByRole("status")).toContainText("Odpovědi jsou uložené v tabletu");
  expect(await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("sf-queue-")).length)).toBe(1);
  await ctx.setOffline(false);
  await expect.poll(
    () => page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("sf-queue-")).length),
    { timeout: 15_000 },
  ).toBe(0);
});
