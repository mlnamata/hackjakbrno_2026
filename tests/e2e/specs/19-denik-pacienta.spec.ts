import { expect, test } from "@playwright/test";
import { newPageAs } from "./helpers";

// Deník pacienta: pacient v aplikaci zapíše nemoc, lékař ji vidí ve složce pacienta.
test("pacient zapíše nemoc do deníku, lékař ji vidí ve složce", async ({ browser }) => {
  const doctor = await newPageAs(await browser.newContext(), "doctor");
  const app = await (await doctor.request.get("/api/v1/patients/S011/app")).json();
  const note = `E2E chřipka ${Date.now() % 100000}`;

  const phone = await (await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })).newPage();
  await phone.goto(app.url);
  await phone.getByTestId("app-diary").click();
  await phone.getByTestId("diary-nemoc").click();
  await phone.getByRole("textbox", { name: "Poznámka (nepovinné)" }).fill(note);
  await phone.getByTestId("diary-save").click();
  await expect(phone.getByRole("status")).toContainText("Zapsáno");
  await expect(phone.getByTestId("diary-list")).toContainText(note);

  await doctor.goto("/pacienti/S011");
  await expect(doctor.getByTestId("patient-diary")).toContainText(note, { timeout: 20_000 });
});
