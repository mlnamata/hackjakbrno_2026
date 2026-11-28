import { expect, test } from "@playwright/test";
import { newPageAs } from "./helpers";

// Moduly (docs/30): pacient na domácí ventilaci má kartu modulu NIV s nálezy a bez spánkových zpráv.
test("modul NIV: karta s daty z cloudu a nálezem, bez spánkových částí", async ({ browser }) => {
  const doctor = await newPageAs(await browser.newContext(), "doctor");
  const mods = await (await doctor.request.get("/api/v1/modules")).json();
  expect(mods.map((m: { id: string }) => m.id)).toEqual(expect.arrayContaining(["sleep", "niv"]));

  await doctor.goto("/pacienti/S081");
  const card = doctor.getByTestId("module-niv");
  await expect(card).toBeVisible({ timeout: 20_000 });
  await expect(card).toContainText("SpO2 průměr");
  await expect(card).toContainText("< 88 %");
  await expect(doctor.getByRole("button", { name: "Zpráva z polygrafie" })).toHaveCount(0);

  await doctor.goto("/pacienti/S011"); // spánkový pacient: karta NIV ne, spánkové zprávy ano
  await expect(doctor.getByRole("button", { name: "Zpráva z polygrafie" })).toBeVisible({ timeout: 20_000 });
  await expect(doctor.getByTestId("module-niv")).toHaveCount(0);
});
