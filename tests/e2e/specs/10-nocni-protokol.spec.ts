import { expect, test } from "@playwright/test";
import { newPageAs } from "./helpers";

test("sestra vyplní noční protokol a lékař ho vidí ve zprávě z titrace", async ({ browser }) => {
  const nurse = await newPageAs(await browser.newContext({ viewport: { width: 1024, height: 768 }, hasTouch: true }), "nurse");
  await nurse.goto("/pacienti/S001/protokol");
  await expect(nurse.getByRole("heading", { name: /Protokol o polysomnografickém vyšetření/ })).toBeVisible();
  await nurse.waitForLoadState("networkidle"); // vyplnit až po hydrataci, jinak React přepíše datum výchozím dneškem
  await nurse.getByLabel("Datum měření").fill("2026-11-10");
  await expect(nurse.getByLabel("Datum měření")).toHaveValue("2026-11-10");
  await nurse.getByLabel("Výška (cm)").fill("158");
  await nurse.getByLabel("TK (např. 120/80)").fill("135/85");
  await nurse.getByRole("group", { name: "Stage 21:45" }).getByRole("button", { name: "W" }).click();
  await nurse.getByLabel("SpO2 min 21:45").fill("91");
  await nurse.getByRole("group", { name: "Pozice 21:45" }).getByRole("button", { name: "BK" }).click();
  await nurse.getByRole("button", { name: "CPAP", exact: true }).click();
  await nurse.getByLabel("Tlak (cm H2O)").fill("9");
  await nurse.getByLabel("Závěr").fill("Titrace bez komplikací.");
  await nurse.getByRole("button", { name: "Uložit protokol" }).click();
  await expect(nurse.getByRole("status")).toContainText("Noční protokol S001-psgprot-");

  const doctor = await newPageAs(await browser.newContext(), "doctor");
  const r = await doctor.request.post("/api/v1/reports", { data: { patient_id: "S001", template: "psg-titrace" } });
  expect(r.ok()).toBeTruthy();
  expect(JSON.stringify(await r.json())).toContain("CPAP 9 cm H2O");
});
