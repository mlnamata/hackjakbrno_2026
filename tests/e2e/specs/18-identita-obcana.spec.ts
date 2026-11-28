import { expect, test } from "@playwright/test";

// Aplikace pacienta: přihlášení přes Identitu občana (simulace), telefon si přihlášení pamatuje, odhlášení.
test("pacient se přihlásí přes Identitu občana a telefon si to zapamatuje", async ({ browser }) => {
  const phone = await (await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })).newPage();
  await phone.goto("/aplikace");
  await phone.getByTestId("app-nia").click();
  await expect(phone.getByTestId("sim-dot")).toBeVisible(); // simulace jen červenou tečkou, bez textu
  await expect(phone.getByText(/simulace/i)).toHaveCount(0);
  await phone.getByRole("button", { name: "Mobilní klíč eGovernmentu" }).click();
  await phone.getByTestId("nia-rc").fill("545301/4170");
  await phone.getByRole("button", { name: "Přihlásit", exact: true }).click();
  await expect(phone.getByRole("heading", { name: "Vaše terapie" })).toBeVisible({ timeout: 20_000 });
  await expect(phone.getByText("S001 · žena")).toBeVisible();
  const manifest = await phone.locator('link[rel="manifest"]').getAttribute("href");
  expect(manifest).toMatch(/^\/aplikace\/[^/]+\/manifest\.webmanifest$/);

  await phone.goto("/aplikace"); // zapamatováno → rovnou do aplikace
  await expect(phone.getByRole("heading", { name: "Vaše terapie" })).toBeVisible({ timeout: 20_000 });
  await phone.getByRole("button", { name: "Odhlásit z tohoto telefonu" }).click();
  await expect(phone.getByText("Z tohoto telefonu jste odhlášen(a).")).toBeVisible();

  await phone.goto("/aplikace/nia");
  await phone.getByRole("button", { name: "Bankovní identita" }).click();
  await phone.getByTestId("nia-rc").fill("6208011110");
  await phone.getByRole("button", { name: "Přihlásit", exact: true }).click();
  await expect(phone.getByText("není pacientem spánkového centra")).toBeVisible();
});
