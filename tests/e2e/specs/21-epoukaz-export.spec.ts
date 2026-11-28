import { expect, test } from "@playwright/test";
import { newPageAs } from "./helpers";

// eRecept / ePoukaz (docs/25): předvyplněná objednávka, výstrahy musí sestra potvrdit „Beru na vědomí“,
// jinak nejde odeslat. Export pro pojišťovnu = jedno PDF s pěti dokumenty.
test("sestra objedná pomůcky: výstrahy blokují odeslání, dokud je nepotvrdí", async ({ browser }) => {
  const nurse = await newPageAs(await browser.newContext(), "nurse");
  await nurse.goto("/pacienti/S011/objednavka");
  await expect(nurse.getByRole("heading", { name: "Objednávka pomůcek (ePoukaz)" })).toBeVisible({ timeout: 20_000 });
  await expect(nurse.getByLabel("Odůvodnění")).toHaveValue(/G47\.3/); // dlouhou žádost nevyplňuje ručně

  await nurse.getByTestId("order-item-maska").check(); // maska bez velikosti + nízká adherence S011 = výstrahy
  await nurse.getByTestId("order-mask-size").selectOption(""); // velikost se jinak předvyplní z minulé objednávky (docs/25 §8)
  const list = nurse.getByTestId("order-warnings");
  await expect(list).toContainText("není uvedena velikost", { timeout: 10_000 });
  const send = nurse.getByRole("button", { name: "Odeslat ePoukaz" });
  await expect(send).toBeDisabled();

  const acks = list.getByRole("checkbox", { name: "Beru na vědomí" });
  const n = await acks.count();
  expect(n).toBeGreaterThan(0);
  for (let i = 0; i < n; i++) await acks.nth(i).check();
  await expect(send).toBeEnabled();
  await send.click();
  await expect(nurse.getByRole("heading", { name: "Objednávka odeslána" })).toBeVisible({ timeout: 20_000 });
  await expect(nurse.getByText(/ePoukaz SIM/).first()).toBeVisible();

  // server bez potvrzení neodešle (ochrana i mimo UI)
  const r = await nurse.request.post("/api/v1/orders", { data: { patient_id: "S011", items: [{ code: "maska", qty: 1 }] } });
  expect(r.status()).toBe(409);
});

test("export pro pojišťovnu: přehled pěti dokumentů a PDF ke stažení", async ({ browser }) => {
  const doctor = await newPageAs(await browser.newContext(), "doctor");
  await doctor.goto("/pacienti/S011");
  const box = doctor.getByTestId("insurance-export");
  await expect(box.getByRole("link", { name: /Export pro pojišťovnu/ })).toBeVisible({ timeout: 20_000 });
  for (const label of ["Zpráva z polygrafie", "Zpráva z titrace PSG", "Kontrola PAP", "Příloha k žádosti o PAP", "Noční protokol (PSG)"]) {
    await expect(box.getByRole("list", { name: "Obsah exportu" })).toContainText(label);
  }
  const pdf = await doctor.request.get("/api/v1/patients/S011/insurance-export");
  expect(pdf.status()).toBe(200);
  expect(pdf.headers()["content-type"]).toContain("application/pdf");
  expect((await pdf.body()).subarray(0, 5).toString()).toBe("%PDF-");
});
