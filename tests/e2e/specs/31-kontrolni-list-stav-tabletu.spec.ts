import { expect, test } from "@playwright/test";
import { kioskPick, newPageAs } from "./helpers";

// #65: kontrolní list před návštěvou (jedna stránka k tisku) a stav tabletu v reálném čase se zrušením.
test("kontrolní list před návštěvou: body k projití, terapie, nároky s předvyplněným poukazem", async ({ browser }) => {
  const doctor = await newPageAs(await browser.newContext(), "doctor");
  await doctor.goto("/pacienti/S011");
  await doctor.getByTestId("visit-checklist-link").click();
  await doctor.waitForURL(/\/pacienti\/S011\/kontrola/);
  const list = doctor.getByTestId("visit-checklist");
  await expect(list).toBeVisible({ timeout: 20_000 });
  await expect(list.getByRole("heading", { name: /K projití na kontrole/ })).toBeVisible();
  await expect(list).toContainText("Noci ≥ 4 h");
  await expect(list).toContainText("Nároky na komponenty");
  await expect(doctor.getByRole("button", { name: "Tisk / uložit PDF" })).toBeVisible();
});

test("stav tabletu v reálném čase: odesláno → pacient vyplňuje → zrušení omylem odeslaného", async ({ browser }) => {
  const nurse = await newPageAs(await browser.newContext(), "nurse");
  const name = `E2E stav ${Date.now() % 100000}`;
  const reg = await nurse.request.post("/api/v1/kiosk/tablets/register", { data: { name } });
  const tid = (await reg.json()).id as string;
  expect((await nurse.request.post(`/api/v1/kiosk/tablets/${tid}/open`, { data: { patient_id: "S011" } })).ok()).toBeTruthy();

  await kioskPick(nurse, "S011", "Předat tablet"); // výběr tabletu se ukáže po zvolení pacienta
  const state = nurse.getByTestId(`tablet-state-${name}`);
  await expect(state).toContainText("odesláno", { timeout: 20_000 });
  await nurse.request.post(`/api/v1/kiosk/tablets/${tid}/poll`); // tablet si dotazník převezme
  await expect(state).toContainText("pacient vyplňuje", { timeout: 10_000 });

  nurse.once("dialog", (d) => d.accept());
  const card = nurse.getByTestId("tablet-list").locator("li", { hasText: name });
  await card.getByRole("button", { name: "Zrušit dotazník" }).click();
  await expect(state).toContainText("zrušeno", { timeout: 10_000 });
  await nurse.request.delete(`/api/v1/kiosk/tablets/${tid}`);
});
