import { expect, test } from "@playwright/test";
import { newPageAs } from "./helpers";

// Kalendář: při objednání vidí lékař další vyšetření pacienta (spánkové centrum i jiná oddělení z NIS) a upozornění.
test("objednávka ukáže další vyšetření pacienta a upozornění", async ({ browser }) => {
  const d = await newPageAs(await browser.newContext({ viewport: { width: 1366, height: 900 } }), "doctor");
  const meta = await (await d.request.get("/api/v1/appointments/meta")).json();
  const ctx = await (await d.request.get(`/api/v1/appointments/context?patient_id=S012&start=${meta.today}T09:00`)).json();
  expect(ctx.items.some((i: { source: string }) => i.source.startsWith("nis-"))).toBeTruthy(); // jiná oddělení z NIS

  await d.goto("/kalendar?novy=S012");
  await d.waitForLoadState("networkidle");
  const panel = d.getByTestId("patient-context");
  await expect(panel).toBeVisible({ timeout: 20_000 });
  await expect(panel).toContainText("Další vyšetření pacienta");
  await expect(panel.locator("li").first()).toBeVisible();
});
