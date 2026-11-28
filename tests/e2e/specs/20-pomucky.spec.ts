import path from "node:path";
import { expect, test } from "@playwright/test";
import { newPageAs } from "./helpers";

// Pomůcky: sestra přidá obrázek výrobku do katalogu a předepíše pacientovi masku, čímž vyřídí jeho žádost z aplikace.
test("sestra nahraje obrázek do katalogu a předepíše masku, žádost pacienta se vyřídí", async ({ browser }) => {
  const nurse = await newPageAs(await browser.newContext(), "nurse");
  const req = await (await nurse.request.post("/api/v1/patient-app/demo-S011/component-requests", { data: { components: ["maska"], note: "E2E" } })).json();

  await nurse.goto("/pomucky");
  await nurse.waitForLoadState("networkidle");
  await nurse.getByRole("tab", { name: "Katalog" }).click();
  await nurse.getByTestId("upload-maska-nosni-m").setInputFiles(path.join(__dirname, "fixtures-maska.png"));
  await expect(nurse.getByTestId("catalog-maska").getByRole("img", { name: "Nosní maska" })).toBeVisible({ timeout: 15_000 });

  await nurse.goto(`/pomucky?pacient=S011&zadost=${req.id}`);
  await expect(nurse.getByTestId("aids-patient")).toContainText("S011", { timeout: 15_000 });
  const card = nurse.getByTestId("aids-catalog").locator("li").filter({ hasText: "Nosní maska" });
  await expect(card.getByRole("img", { name: "Nosní maska" })).toBeVisible();
  await card.getByRole("button", { name: "M", exact: true }).click();
  await card.getByRole("button", { name: "Přidat" }).click();
  await expect(nurse.getByTestId("aids-cart")).toContainText("Nosní maska");
  await nurse.getByRole("button", { name: "Předepsat a vyřídit žádost" }).click();
  // kontrola předpisu (docs/25): S011 má nízkou adherenci a nárok na masku ještě nevznikl → výstrahy k potvrzení
  const warn = nurse.getByTestId("rx-warnings");
  await expect(warn).toBeVisible({ timeout: 15_000 });
  for (const box of await warn.getByRole("checkbox").all()) await box.check();
  await nurse.getByRole("button", { name: "Potvrdit výstrahy a předepsat" }).click();
  await expect(nurse.getByRole("status").filter({ hasText: "Předepsáno" })).toBeVisible({ timeout: 15_000 });

  const mine = await (await nurse.request.get("/api/v1/patient-app/demo-S011/components")).json();
  expect(mine.requests.find((r: { id: number }) => r.id === req.id).status).toBe("ready");
});
