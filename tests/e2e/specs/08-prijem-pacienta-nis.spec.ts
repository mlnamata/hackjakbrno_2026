import { expect, test } from "@playwright/test";
import { newPageAs } from "./helpers";

// Fiktivní RČ ze simulovaného adresáře NIS (pi/backend/app/connectors/nis_directory.py), kontrolní číslice neplatná.
test("příjem pacienta podle RČ: existující, nový a neznámý, v NIS-A (HL7) i NIS-B (FHIR)", async ({ browser }) => {
  const nurse = await newPageAs(await browser.newContext(), "doctor");
  await nurse.goto("/pacienti");
  await nurse.waitForLoadState("networkidle");
  await nurse.keyboard.press("Alt+KeyP"); // pop-up Vyhledání pacienta → Kmenový registr
  const dlg = nurse.getByTestId("patient-search");
  await dlg.getByRole("tab", { name: "Kmenový registr" }).click();
  // kmenový registr hned ukáže seznam pacientů NIS (jen maska, bez jmen a celého RČ)
  await expect(nurse.getByTestId("nis-row-0")).toContainText("545301/****");
  await expect(nurse.getByTestId("ps-results")).not.toContainText("Hrubá");
  const rc = nurse.getByTestId("ps-nis-rc");
  const load = dlg.getByRole("button", { name: "Hledat", exact: true });

  for (const [nis, marker] of [["nis-a", "QRY^A19"], ["nis-b", "Patient?identifier="]] as const) {
    expect((await nurse.request.put("/api/v1/connectors/active", { data: { nis } })).ok()).toBeTruthy();
    await rc.fill("545301/4170");
    await load.click();
    await expect(nurse.getByRole("status").filter({ hasText: "Pacient už je evidován" })).toContainText("S001");
    await expect(nurse.getByTestId("ps-results")).toContainText("A. H."); // jen iniciály, ne jméno
    await expect(nurse.getByText("Hrubá")).toHaveCount(0);
    await nurse.getByText("Ukázat výměnu s NIS").click();
    await expect(nurse.getByLabel("Výměna s NIS")).toContainText(marker);
  }

  await rc.fill("7511201000");
  await load.click();
  await expect(nurse.getByTestId("ps-results")).toContainText("T. V.");

  await rc.fill("6208011110");
  await load.click();
  await expect(nurse.getByRole("alert").filter({ hasText: /není v nemocničním systému|platný tvar/ })).toBeVisible();
  await nurse.request.put("/api/v1/connectors/active", { data: { nis: "nis-a" } });
});
