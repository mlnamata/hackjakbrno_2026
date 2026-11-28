import { expect, test } from "@playwright/test";
import { newPageAs } from "./helpers";

// Přehled: okno „Nové zprávy od pacientů“ ukazuje vlákna čekající na odpověď a klik otevře vlákno ve Zprávách.
test("Přehled ukazuje nové zprávy od pacientů a otevře vlákno", async ({ browser }) => {
  const nurse = await newPageAs(await browser.newContext(), "nurse");
  // vlastní zpráva pacienta, ať test nezávisí na demo datech
  const text = `Maska mi v noci píská, E2E ${Date.now() % 100000}`;
  const r = await nurse.request.post("/api/v1/patient-app/demo-S011/threads", { data: { topic: "maska", text } });
  expect(r.ok()).toBeTruthy();

  await nurse.goto("/");
  const card = nurse.getByTestId("overview-messages");
  const item = card.locator("li").filter({ hasText: text });
  await expect(item).toBeVisible({ timeout: 20_000 });
  await expect(item).toContainText("Maska a pomůcky");
  await item.getByRole("link").click();
  await nurse.waitForURL(/\/zpravy-pacientu\?vlakno=\d+/);
  await expect(nurse.getByRole("heading", { name: /Maska a pomůcky/ })).toBeVisible({ timeout: 15_000 });
  await expect(nurse.getByRole("button", { name: "Odeslat odpověď" })).toBeVisible(); // vlákno je otevřené k odpovědi
});
