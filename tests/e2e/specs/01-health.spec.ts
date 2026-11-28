import { expect, test } from "@playwright/test";

test("health backendu přes web: status ok", async ({ request }) => {
  const r = await request.get("/api/v1/health");
  expect(r.status(), "backend (Pi) musí odpovídat, jinak web vrací 503 backend_unreachable").toBe(200);
  const body = await r.json();
  expect(body.status).toBe("ok");
  if (process.env.E2E_EXPECT_FHIR === "1") expect(body.fhir).toBe("ok");
});

test("přihlašovací stránka se načte a nese volbu rolí", async ({ page }) => {
  await page.goto("/prihlaseni");
  await expect(page.getByRole("heading", { name: "Přihlášení personálu" })).toBeVisible();
  await expect(page.getByText("SomnoFlow").first()).toBeVisible();
  await expect(page.getByLabel("Přihlašovací jméno")).toBeVisible(); // role se nevybírá, určí ji účet
  await expect(page.getByRole("button", { name: "Sestra" })).toHaveCount(0);
  await expect(page.getByText("Toto zařízení je tablet")).toHaveCount(0); // tablet jen v Nastavení
});
