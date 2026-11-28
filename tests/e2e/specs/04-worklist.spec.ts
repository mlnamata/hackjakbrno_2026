import { expect, test } from "@playwright/test";
import { newPageAs } from "./helpers";

test("worklist obsahuje varování o nepoužívání přístroje a filtr funguje", async ({ browser }) => {
  const d = await newPageAs(await browser.newContext(), "doctor");
  await d.goto("/");
  await expect(d.getByText("Nepoužívá přístroj").first()).toBeVisible({ timeout: 20_000 });
  const all = await d.locator("#worklist ul > li").count();
  await d.getByRole("button", { name: /^Vysoká/ }).click();
  const high = await d.locator("#worklist ul > li").count();
  expect(high).toBeGreaterThan(0);
  expect(high).toBeLessThanOrEqual(all);
});
