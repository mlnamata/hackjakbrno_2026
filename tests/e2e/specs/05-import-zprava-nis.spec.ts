import { expect, test } from "@playwright/test";
import path from "node:path";
import { VZORY, newPageAs } from "./helpers";

test("import Nox PSG → varování TST → potvrzení → zpráva → NIS-A i NIS-B", async ({ browser }) => {
  const d = await newPageAs(await browser.newContext(), "doctor");

  await d.goto("/import");
  await d.setInputFiles("#file", path.join(VZORY, "nox_S001_psg.json"));
  await expect(d.getByText("Nesoulad v datech")).toBeVisible({ timeout: 20_000 });
  await expect(d.getByText(/313[.,]4/)).toBeVisible(); // součet stadií ≠ TST
  await d.getByRole("button", { name: /Potvrdit a zapsat/ }).click();
  await expect(d.getByRole("status").filter({ hasText: /Importováno|Import potvrzen/ })).toBeVisible({ timeout: 30_000 });

  await d.goto("/pacienti/S001");
  await d.getByRole("button", { name: /titrace PSG/ }).click();
  await d.waitForURL(/\/zpravy\//);
  await expect(d.getByRole("heading", { level: 1 })).toBeVisible();
  // AI návrhy (pokud nějaké jsou) musí lékař potvrdit, jinak nejde finalizovat
  for (const b of await d.getByRole("button", { name: "Potvrdit", exact: true }).all()) await b.click();
  // Potvrdit a finalizovat → celoobrazovkový upravitelný náhled → Podepsat a odeslat (NIS-A)
  await d.getByTestId("report-open-doc").click();
  const doc = d.getByTestId("report-doc");
  await expect(doc).toBeVisible();
  const first = doc.locator("textarea").first();
  await first.click();
  await first.press("End");
  await first.type(" Doplněno v náhledu.");
  await doc.locator("#doc-nis").selectOption("nis-a");
  await doc.getByTestId("report-sign-send").click();
  await expect(d.getByRole("status")).toContainText("podepsána a odeslána do nis-a", { timeout: 20_000 });
  await expect(doc).toBeHidden();

  // podepsanou zprávu jde z náhledu (klik na náhled vpravo) poslat i do NIS-B; text už upravit nejde
  await d.getByTestId("report-preview").click();
  await expect(doc.locator("textarea").first()).toHaveAttribute("readonly", "");
  await expect(doc.locator("textarea").first()).toHaveValue(/Doplněno v náhledu\./);
  await doc.locator("#doc-nis").selectOption("nis-b");
  await doc.getByTestId("report-sign-send").click();
  await expect(d.getByRole("status")).toContainText("odeslána do nis-b", { timeout: 20_000 });

  await d.goto("/integrace");
  await expect(d.getByRole("heading", { name: /Schránka NIS-A/ })).toBeVisible();
  await expect(d.getByRole("heading", { name: /Schránka NIS-B/ })).toBeVisible();
  await expect(d.locator("pre").first()).toBeVisible({ timeout: 20_000 });
});
