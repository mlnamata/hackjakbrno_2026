import { expect, test } from "@playwright/test";
import path from "node:path";
import { newPageAs } from "./helpers";

// docs/28 §F2: pacient napíše zprávu s fotkou, sestra odpoví, pacient vidí upozornění a odpověď.
test("zpráva pacienta, odpověď sestry", async ({ browser }) => {
  const nurse = await newPageAs(await browser.newContext(), "nurse");
  const app = await (await nurse.request.get("/api/v1/patients/S011/app")).json();
  const tag = `E2E ${Date.now() % 100000}`;
  const phone = await (await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })).newPage();
  await phone.goto(app.url);
  await phone.getByTestId("app-messages").click();
  await expect(phone.getByTestId("msg-notice")).toContainText("155");
  await phone.getByTestId("msg-new").click();
  await phone.getByTestId("msg-topic-maska").click();
  await phone.getByTestId("msg-text").fill(`${tag} maska mi tlačí na nose`);
  await phone.getByTestId("msg-send").click();
  await expect(phone.getByTestId("msg-thread")).toContainText(`${tag} maska`);
  await phone.getByTestId("msg-photo").setInputFiles(path.join(__dirname, "fixtures-maska.png"));
  await expect(phone.getByAltText("Poslaná fotka")).toBeVisible();

  await nurse.goto("/zpravy-pacientu");
  await nurse.waitForLoadState("networkidle");
  await nurse.getByTestId("staff-threads").getByRole("button").filter({ hasText: "Maska a pomůcky" }).first().click(); // poslední zpráva je fotka
  await expect(nurse.getByTestId("staff-thread")).toContainText(`${tag} maska`);
  await expect(nurse.getByAltText("Fotka od pacienta")).toBeVisible();
  await nurse.getByTestId("staff-reply").fill("Přijďte prosím, vyměníme masku.");
  await nurse.getByRole("button", { name: "Odeslat odpověď" }).click();
  await expect(nurse.getByTestId("staff-thread")).toContainText("vyměníme masku");

  await phone.goto(app.url);
  await expect(phone.getByText("Odpověď ze spánkové ambulance").first()).toBeVisible();
  await phone.getByRole("link", { name: "Otevřít zprávy" }).first().click();
  await expect(phone.getByText("nová odpověď").first()).toBeVisible();
});
