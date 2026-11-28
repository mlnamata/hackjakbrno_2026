import { expect, test } from "@playwright/test";
import { newPageAs } from "./helpers";

// AI jen navrhuje (AGENTS.md §3): návrh je odlišený, finalizace čeká na potvrzení lékařem, původ uvádí model.
test("AI návrh sekce zprávy: odlišený, blokuje finalizaci do potvrzení, uvádí model", async ({ browser }) => {
  const d = await newPageAs(await browser.newContext(), "doctor");
  const r = await d.request.post("/api/v1/reports", { data: { patient_id: "S001", template: "pg" } });
  expect(r.ok()).toBeTruthy();
  await d.goto(`/zpravy/${(await r.json()).id}`);
  const section = d.locator("section").filter({ has: d.locator("#sec-doporuceni") });
  await section.getByRole("button", { name: "Návrh AI" }).click();
  await expect(d.getByRole("status").filter({ hasText: "AI návrh je připravený" })).toBeVisible({ timeout: 20_000 });
  await expect(section.getByText("návrh AI")).toBeVisible();
  await d.getByTestId("report-open-doc").click(); // celoobrazovkový náhled: AI návrh blokuje podpis
  const sign = d.getByTestId("report-sign-send");
  await expect(sign).toBeDisabled();
  await d.getByTestId("report-doc").getByRole("button", { name: "Potvrdit návrh" }).click();
  await expect(sign).toBeEnabled();
  await d.getByRole("button", { name: "Zavřít náhled" }).click();
  await expect(d.locator("section").filter({ hasText: "Původ údajů" })).toContainText("AI:");
});
