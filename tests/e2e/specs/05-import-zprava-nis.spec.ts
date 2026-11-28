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
  await expect(d.getByRole("status").filter({ hasText: /Importováno|Simulace/ })).toBeVisible({ timeout: 30_000 });

  await d.goto("/pacienti/S001");
  await d.getByRole("button", { name: /titrace PSG/ }).click();
  await d.waitForURL(/\/zpravy\//);
  await expect(d.getByRole("heading", { level: 1 })).toBeVisible();
  // AI návrhy (pokud nějaké jsou) musí lékař potvrdit, jinak nejde finalizovat
  for (const b of await d.getByRole("button", { name: "Potvrdit", exact: true }).all()) await b.click();
  await d.getByRole("button", { name: /Finalizovat/ }).click();
  await expect(d.getByRole("status")).toContainText("finalizována", { timeout: 20_000 });

  for (const nis of ["nis-a", "nis-b"]) {
    await d.locator("#nis").selectOption(nis);
    await d.getByRole("button", { name: "Odeslat", exact: true }).click();
    await expect(d.getByRole("status")).toContainText(`Odesláno do ${nis}`, { timeout: 20_000 });
  }

  await d.goto("/integrace");
  await expect(d.getByRole("heading", { name: /Schránka NIS-A/ })).toBeVisible();
  await expect(d.getByRole("heading", { name: /Schránka NIS-B/ })).toBeVisible();
  await expect(d.locator("pre").first()).toBeVisible({ timeout: 20_000 });
});
