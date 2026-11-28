import { expect, test } from "@playwright/test";
import { newPageAs } from "./helpers";

// docs/28 §F1: pacient si píše poznámky; sdílenou vidí lékař ve složce, soukromou ne.
test("soukromá a sdílená poznámka pacienta", async ({ browser }) => {
  const doctor = await newPageAs(await browser.newContext(), "doctor");
  const app = await (await doctor.request.get("/api/v1/patients/S010/app")).json();
  const tag = `E2E ${Date.now() % 100000}`;
  const phone = await (await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })).newPage();
  await phone.goto(app.url);
  await phone.getByTestId("app-notes").click();
  await phone.getByTestId("note-text").fill(`${tag} soukromá`);
  await phone.getByTestId("note-save").click();
  await expect(phone.getByRole("status")).toContainText("jen vy");
  await phone.getByTestId("note-text").fill(`${tag} pro lékaře`);
  await phone.getByTestId("note-shared").check();
  await phone.getByTestId("note-save").click();
  await expect(phone.getByTestId("note-list")).toContainText(`${tag} pro lékaře`);

  await doctor.goto("/pacienti/S010");
  const card = doctor.getByTestId("patient-notes");
  await expect(card).toContainText(`${tag} pro lékaře`, { timeout: 20_000 });
  await expect(card).not.toContainText(`${tag} soukromá`);
});
