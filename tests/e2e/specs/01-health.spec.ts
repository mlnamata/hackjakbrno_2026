import { expect, test } from "@playwright/test";

test("health backendu přes web: status ok", async ({ request }) => {
  const r = await request.get("/api/v1/health");
  expect(r.status(), "backend (Pi) musí odpovídat, jinak web vrací 503 backend_unreachable").toBe(200);
  const body = await r.json();
  expect(body.status).toBe("ok");
  if (process.env.E2E_EXPECT_FHIR === "1") expect(body.fhir).toBe("ok");
});

test("přihlašovací stránka: rychlý vstup bez hesla a jméno s heslem, bez volby tabletu", async ({ page }) => {
  await page.goto("/prihlaseni");
  await expect(page.getByRole("heading", { name: "Přihlášení" })).toBeVisible();
  await expect(page.getByText("ClinicFlow").first()).toBeVisible();
  await expect(page.getByLabel("Přihlašovací jméno")).toBeVisible();
  await expect(page.getByText("Toto zařízení je tablet")).toHaveCount(0); // tablet je v menu profilu
  await expect(page.getByTestId("quick-pacient")).toBeVisible();
});

test("rychlý vstup: Sestra bez hesla, autor úkolu v kalendáři", async ({ page }) => {
  await page.goto("/prihlaseni");
  await page.waitForLoadState("networkidle");
  await page.getByTestId("quick-sestra").click();
  await page.waitForURL((u) => !u.pathname.startsWith("/prihlaseni"));
  const me = await (await page.request.get("/api/auth/me")).json();
  expect(me.role).toBe("nurse");
  const todo = await (await page.request.post("/api/v1/todos", { data: { text: `E2E úkol ${Date.now()}` } })).json();
  expect(todo.created_by).toBe("Sestra");
  await page.request.delete(`/api/v1/todos/${todo.id}`);
});
