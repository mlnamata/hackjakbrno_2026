import { expect, test } from "@playwright/test";
import { newPageAs } from "./helpers";

// docs/28 §F3: pacient zadá e-mail se souhlasem → čeká na ověření; neplatný odkaz z e-mailu se nepřijme.
test("e-mail se souhlasem čeká na ověření", async ({ browser }) => {
  const doctor = await newPageAs(await browser.newContext(), "doctor");
  const app = await (await doctor.request.get("/api/v1/patients/S014/app")).json();
  const phone = await (await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })).newPage();
  await phone.goto(app.url);
  await phone.getByTestId("app-settings").click();
  await phone.getByTestId("email-input").fill(`e2e${Date.now() % 100000}@example.org`);
  await expect(phone.getByTestId("email-save")).toBeDisabled(); // bez souhlasu nejde
  await phone.getByTestId("email-consent").check();
  await phone.getByTestId("email-save").click();
  await expect(phone.getByRole("status")).toContainText("Klikněte v něm na odkaz");
  await expect(phone.getByTestId("email-state")).toContainText("Čekáme na potvrzení");
  const staff = await (await doctor.request.get("/api/v1/patients/S014/email")).json();
  expect(staff).toMatchObject({ has_email: true, verified: false });

  await phone.goto("/pacient/email/overit?k=neplatny");
  await expect(phone.getByTestId("email-link-state")).toContainText("neplatí");
});
