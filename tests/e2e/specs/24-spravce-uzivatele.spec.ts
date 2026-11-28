import { expect, test } from "@playwright/test";
import { newPageAs } from "./helpers";

// Správce (docs/27): založí uživatele, ten si při prvním přihlášení změní dočasné heslo (#71), má svou roli,
// po zablokování se už nepřihlásí.
test("správce založí sestru, upraví profil, zablokuje ji", async ({ browser }) => {
  const admin = await newPageAs(await browser.newContext(), "admin");
  const user = `e2e${Date.now() % 100000}`;
  await admin.goto("/uzivatele");
  await admin.waitForLoadState("networkidle");
  await admin.getByTestId("acc-username").fill(user);
  await admin.getByTestId("acc-label").fill("Sestra E2E");
  await admin.getByTestId("acc-role").selectOption("nurse");
  await admin.getByTestId("acc-password").fill("Heslo12345");
  await admin.getByRole("button", { name: "Založit" }).click();
  const row = admin.getByTestId(`acc-${user}`);
  await expect(row).toContainText("Sestra E2E", { timeout: 15_000 });

  // nová sestra se přihlásí a má práva sestry
  const page = await (await browser.newContext()).newPage();
  await page.goto("/prihlaseni");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Přihlašovací jméno").fill(user);
  await page.getByLabel("Heslo").fill("Heslo12345");
  await page.getByRole("button", { name: "Přihlásit", exact: true }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/prihlaseni"));
  // dočasné heslo od správce: nejdřív změna hesla, do té doby ani API
  await expect(page).toHaveURL(/\/zmena-hesla/);
  expect((await page.request.get("/api/v1/patients")).status()).toBe(403);
  await page.getByLabel("Současné heslo").fill("Heslo12345");
  await page.getByLabel("Nové heslo", { exact: true }).fill("MojeHeslo2026");
  await page.getByLabel("Nové heslo znovu").fill("MojeHeslo2026");
  await page.getByRole("button", { name: "Změnit heslo" }).click();
  await page.waitForURL((u) => u.pathname === "/");
  expect((await page.request.get("/api/v1/patients")).status()).toBe(200);
  await expect(page.getByRole("complementary", { name: "Navigace aplikace" })).toContainText("Sestra E2E");
  await expect(page.getByRole("link", { name: "Nastavení" })).toHaveCount(0);

  // úprava profilu a zablokování
  await row.getByRole("button", { name: "Upravit profil" }).click();
  await row.getByLabel("Jméno a titul").fill("Sestra E2E Nová");
  await row.getByRole("button", { name: "Uložit" }).click();
  await expect(row).toContainText("Sestra E2E Nová");
  await row.getByRole("button", { name: "Zablokovat" }).click();
  await expect(row).toContainText("zablokovaný");
  const r = await page.request.post("/api/auth/login", { data: { username: user, password: "MojeHeslo2026" } });
  expect(r.status()).toBe(401);
  page.on("dialog", (d) => d.accept());
  admin.on("dialog", (d) => d.accept());
  await row.getByRole("button", { name: "Smazat" }).click();
  await expect(row).toHaveCount(0);
});
