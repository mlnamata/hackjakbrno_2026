import { expect, test } from "@playwright/test";
import { newPageAs } from "./helpers";

// Pacient žádá o pomůcky podle posledních předpisů; sestra si nastaví hloubku výpisu žádostí.
test("pacient vidí poslední předpis a žádá „stejné jako minule“, sestra vidí podrobnosti a historii", async ({ browser }) => {
  const nurse = await newPageAs(await browser.newContext(), "nurse");
  // předpis masky z katalogu (výstrahy kontroly potvrdíme, jako by to udělala sestra)
  const body = { items: [{ product_id: "maska-celoobliceova", size: "M", qty: 1 }], acknowledged: [] as string[] };
  let r = await nurse.request.post("/api/v1/patients/S015/prescriptions", { data: body });
  if (r.status() === 409) {
    const w = (await r.json()).detail.warnings as { key: string }[];
    r = await nurse.request.post("/api/v1/patients/S015/prescriptions", { data: { ...body, acknowledged: w.map((x) => x.key) } });
  }
  expect(r.ok()).toBeTruthy();

  const phone = await (await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })).newPage();
  await phone.goto("/pacient/demo-S015/pomucky");
  await expect(phone.getByTestId("aid-last-maska")).toContainText("Celoobličejová (oronazální) maska, velikost M", { timeout: 20_000 });
  const note = `E2E předpis ${Date.now() % 100000}`;
  await phone.getByTestId("aid-maska").check();
  await expect(phone.getByTestId("aid-change-maska")).not.toBeChecked(); // výchozí: stejné jako minule
  await phone.getByRole("textbox").fill(note);
  await phone.getByTestId("aid-send").click();
  await expect(phone.getByRole("status")).toContainText("poslali sestře");

  await nurse.goto("/");
  const item = nurse.getByTestId("aid-inbox").locator("li").filter({ hasText: note });
  await expect(item).toBeVisible({ timeout: 20_000 });
  await nurse.getByTestId("aid-full").check();
  await expect(item).toContainText("stejné jako minule");
  await expect(item).toContainText("vel. M");

  await item.getByRole("button", { name: "Vyřízeno" }).click();
  await expect(nurse.getByTestId("aid-inbox").locator("li").filter({ hasText: note })).toHaveCount(0); // aktivní: zmizí
  await nurse.getByTestId("aid-depth").getByRole("radio", { name: "30 dní" }).click();
  await expect(nurse.getByTestId("aid-inbox").locator("li").filter({ hasText: note })).toContainText("vyřízeno", { timeout: 10_000 });
});
