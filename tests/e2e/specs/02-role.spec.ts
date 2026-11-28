import { expect, test } from "@playwright/test";
import { DEMO_ON, newPageAs } from "./helpers";

test("lékař vidí Nastavení, správu uživatelů a konfiguraci jen správce, sestra nic z toho", async ({ browser }) => {
  const d = await newPageAs(await browser.newContext(), "doctor");
  await d.getByTestId("profile-button").click(); // systémové stránky jsou v menu profilu
  await expect(d.getByRole("link", { name: "Nastavení" })).toBeVisible();
  await expect(d.getByRole("link", { name: "Uživatelé" })).toHaveCount(0);
  expect((await d.request.get("/api/admin/config")).status()).toBe(403);
  expect((await d.request.get("/api/v1/accounts")).status()).toBe(403);

  const a = await newPageAs(await browser.newContext(), "admin");
  await a.getByTestId("profile-button").click(); // systémové stránky jsou v menu profilu
  await expect(a.getByRole("link", { name: "Uživatelé" })).toBeVisible();
  expect((await a.request.get("/api/admin/config")).status()).toBe(200);

  const n = await newPageAs(await browser.newContext(), "nurse");
  await n.getByTestId("profile-button").click(); // systémové stránky jsou v menu profilu
  await expect(n.getByRole("link", { name: "Nastavení" })).toHaveCount(0);
  await expect(n.getByRole("link", { name: "Integrace NIS" })).toHaveCount(0);
  expect((await n.request.get("/api/admin/config")).status()).toBe(403);
  expect((await n.request.post("/api/v1/connectors/test-send")).status()).toBe(403);
  await n.goto("/nastaveni");
  await expect(n).toHaveURL(/zakazano=1/);
});

test("porota (demo) smí do kliniky, ne do správy", async ({ browser }) => {
  test.skip(!DEMO_ON, "DEMO_MODE není zapnutý (E2E_DEMO=1)");
  const p = await newPageAs(await browser.newContext(), "demo");
  await p.getByTestId("profile-button").click(); // systémové stránky jsou v menu profilu
  await expect(p.getByRole("note")).toContainText("Demo pro porotu");
  await expect(p.getByRole("link", { name: "Integrace NIS" })).toBeVisible();
  await expect(p.getByRole("link", { name: "Nastavení" })).toHaveCount(0);
  expect((await p.request.get("/api/v1/patients")).status()).toBe(200);
  expect((await p.request.post("/api/v1/notifications/dispatch")).status()).toBe(403);
});
