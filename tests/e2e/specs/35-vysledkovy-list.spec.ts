import { expect, test } from "@playwright/test";
import { newPageAs } from "./helpers";

// #93: výsledkový list vyšetření ve formě FN Brno (PG na výšku, PSG na šířku) z menu pacienta.
test("výsledkový list PG a PSG ve formě FN Brno", async ({ browser }) => {
  const doctor = await newPageAs(await browser.newContext({ viewport: { width: 1440, height: 900 } }), "doctor");
  await doctor.goto("/pacienti/S001");
  await doctor.getByTestId("patient-nav").getByRole("link", { name: "Vyšetření" }).click();
  const list = doctor.getByTestId("study-list");
  await expect(list).toContainText("Polysomnografie", { timeout: 20_000 });
  await list.getByRole("listitem").filter({ hasText: "PSG" }).getByRole("link", { name: "Výsledkový list" }).click();
  const psg = doctor.getByTestId("study-sheet-psg");
  await expect(psg).toContainText("Zpráva z polysomnografie");
  await expect(psg).toContainText("Architektura spánku");
  await expect(psg).toContainText("478,9"); // TRT z FHIR
  await expect(doctor.getByRole("button", { name: /Tisk/ })).toBeVisible();
  await doctor.goBack();
  await list.getByRole("listitem").filter({ hasText: "PG" }).first().getByRole("link", { name: "Výsledkový list" }).click();
  await expect(doctor.getByTestId("study-sheet-pg")).toContainText("Zpráva z polygrafického vyšetření");
  await expect(doctor.getByTestId("study-sheet-pg")).toContainText("Závěr:");
});
