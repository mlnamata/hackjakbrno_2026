import { expect, test } from "@playwright/test";
import { newPageAs } from "./helpers";

/** Nejbližší pracovní den aspoň 10 dní po „dnešku“ aplikace (ať test nenarazí na seedované termíny ani minulost). */
function farWeekday(today: string): string {
  const d = new Date(`${today}T12:00:00`);
  d.setDate(d.getDate() + 10);
  while (d.getDay() === 0 || d.getDay() === 6) d.setDate(d.getDate() + 1);
  return d.toISOString().slice(0, 10);
}

test("sestra objedná pacienta, kolize se nepustí, termín jde zrušit", async ({ browser }) => {
  const nurse = await newPageAs(await browser.newContext({ viewport: { width: 1280, height: 900 } }), "nurse");
  const meta = await (await nurse.request.get("/api/v1/appointments/meta")).json();
  const day = farWeekday(meta.today);

  async function book(patientId: string) {
    await nurse.goto(`/kalendar?novy=${patientId}`);
    const dlg = nurse.getByRole("dialog", { name: "Nová objednávka" });
    await expect(dlg).toBeVisible();
    await dlg.getByLabel("Datum").fill(day);
    await dlg.getByLabel("Ambulance").selectOption("Ambulance 2");
    return dlg;
  }

  const dlg = await book("S001");
  await dlg.getByRole("group", { name: "Volné časy" }).getByRole("button", { name: "10:00", exact: true }).click();
  await dlg.getByRole("button", { name: "Objednat", exact: true }).click();
  await expect(nurse.getByRole("dialog")).toBeHidden();
  await expect(nurse.getByRole("status").filter({ hasText: "Pacient objednán" })).toContainText("SMS pacientovi odeslána");
  await nurse.getByRole("region", { name: "Kalendář ambulance" }).getByRole("button", { name: /10:00 (S001|Alena Hrubá)/ }).click();
  await expect(nurse.getByRole("dialog", { name: "Termín" })).toContainText("Ambulance 2");
  await nurse.getByRole("button", { name: "Zavřít" }).first().click();

  // obsazený čas už mezi volnými není a backend kolizi stejně odmítne
  const dlg2 = await book("S002");
  await expect(dlg2.getByRole("group", { name: "Volné časy" }).getByRole("button", { name: "10:00", exact: true })).toHaveCount(0);
  const r = await nurse.request.post("/api/v1/appointments", { data: { patient_id: "S002", start: `${day}T10:15`, resource: "Ambulance 2" } });
  expect(r.status()).toBe(409);

  // zrušení
  await nurse.goto(`/kalendar?pacient=S001`);
  await nurse.getByRole("button", { name: new RegExp(`${Number(day.slice(8))}\\. ${Number(day.slice(5, 7))}\\..*10:00`) }).first().click();
  await nurse.getByRole("button", { name: "Zrušit termín" }).click();
  await nurse.getByRole("button", { name: "Ano, zrušit" }).click();
  await expect(nurse.getByRole("dialog")).toBeHidden();
  const left = await (await nurse.request.get(`/api/v1/appointments?from=${day}T00:00&to=${day}T23:59&patient_id=S001`)).json();
  expect(left).toHaveLength(0);
});
