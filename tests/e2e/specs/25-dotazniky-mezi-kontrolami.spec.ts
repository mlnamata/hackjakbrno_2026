import { expect, test } from "@playwright/test";
import { newPageAs } from "./helpers";

// Dotazníky mezi kontrolami (docs/29): lékař u pacienta vidí kola za rok (ESS, adherence) a nálezy.
test("lékař vidí průběh dotazníků mezi kontrolami za rok", async ({ browser }) => {
  const doctor = await newPageAs(await browser.newContext(), "doctor");
  const api = await doctor.request.get("/api/v1/patients/S030/followup");
  expect(api.ok()).toBeTruthy();
  const j = await api.json();
  expect(j.rounds.length).toBeGreaterThan(0);

  await doctor.goto("/pacienti/S030");
  const card = doctor.getByTestId("followup");
  await expect(card).toBeVisible({ timeout: 20_000 });
  await expect(doctor.getByRole("heading", { name: "Dotazníky mezi kontrolami" })).toBeVisible();
  await expect(card.locator("tbody tr")).toHaveCount(j.rounds.length);
  await expect(card).toContainText(/vyplněno|nevyplněno|čeká na odpověď/);
  await expect(doctor.getByRole("button", { name: "Poslat dotazník teď" })).toBeVisible();
});
