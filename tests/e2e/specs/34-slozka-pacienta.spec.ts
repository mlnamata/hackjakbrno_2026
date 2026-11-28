import { expect, test } from "@playwright/test";
import path from "node:path";
import { VZORY, newPageAs } from "./helpers";

// #92: menu pacienta, složka (nahrání souboru do FHIR, vytažený text, převod na data) a přílohy v chatu oběma směry.
test("složka pacienta: menu, nahrání do FHIR, text, převod exportu na data", async ({ browser }) => {
  const doctor = await newPageAs(await browser.newContext(), "doctor");
  await doctor.goto("/pacienti/S001");
  const nav = doctor.getByTestId("patient-nav");
  await expect(nav).toBeVisible({ timeout: 20_000 });
  for (const item of ["Přehled", "Složka", "Zprávy s pacientem", "Tvorba dokumentu", "Noční protokol", "Pomůcky", "ePoukaz"]) {
    await expect(nav.getByRole("link", { name: item })).toBeVisible();
  }
  await nav.getByRole("link", { name: "Složka" }).click();
  await expect(doctor.getByTestId("folder-items")).toBeVisible({ timeout: 20_000 });

  await doctor.getByTestId("folder-upload").setInputFiles(path.join(VZORY, "nox_S001_pg_report.txt"));
  await expect(doctor.getByRole("status")).toContainText("Uloženo do FHIR", { timeout: 30_000 });
  const row = doctor.getByTestId("folder-items").getByRole("listitem").filter({ hasText: "nox_S001_pg_report.txt" }).first();
  await row.getByRole("button", { name: "FHIR" }).click();
  await expect(doctor.getByRole("dialog")).toContainText('"resourceType": "DocumentReference"');
  await doctor.keyboard.press("Escape");
  await row.getByRole("button", { name: "Text" }).click();
  await expect(doctor.getByRole("dialog")).toContainText("Noxturnal");
  await doctor.keyboard.press("Escape");
  await row.getByRole("button", { name: /Převést na data/ }).click();
  await doctor.waitForURL(/\/import\?id=/);
  await expect(doctor.getByText("nox_S001_pg_report.txt").first()).toBeVisible({ timeout: 20_000 });
});

test("chat: pacient pošle soubor, lékař odpoví s PDF, obojí je ve složce", async ({ browser }) => {
  const doctor = await newPageAs(await browser.newContext(), "doctor");
  const app = await (await doctor.request.get("/api/v1/patients/S012/app")).json();
  const phone = await (await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })).newPage();
  await phone.goto(app.url);
  await phone.getByTestId("app-messages").click();
  await phone.getByTestId("msg-new").click();
  await phone.getByTestId("msg-topic-vysetreni").click();
  await phone.getByTestId("msg-text").fill("Posílám zprávu z jiného vyšetření.");
  await phone.getByTestId("msg-send").click();
  await expect(phone.getByTestId("msg-thread")).toBeVisible();
  await phone.getByTestId("msg-photo").setInputFiles(path.join(VZORY, "nox_S001_pg_report.txt"));
  await expect(phone.getByTestId("attachment-file").first()).toContainText("nox_S001_pg_report.txt");

  await doctor.goto("/zpravy-pacientu?patient=S012");
  await doctor.getByTestId("staff-threads").getByRole("button").filter({ hasText: "Vyšetření a výsledky" }).first().click();
  await expect(doctor.getByTestId("staff-thread")).toContainText("nox_S001_pg_report.txt");
  await doctor.getByTestId("staff-reply").fill("Návod v příloze.");
  await doctor.getByTestId("staff-attach").setInputFiles({ name: "navod.pdf", mimeType: "application/pdf",
    buffer: Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n") });
  await expect(doctor.getByTestId("staff-thread")).toContainText("navod.pdf");

  await doctor.goto("/pacienti/S012/slozka");
  const items = doctor.getByTestId("folder-items");
  await expect(items).toContainText("navod.pdf", { timeout: 20_000 });
  await expect(items).toContainText("nox_S001_pg_report.txt");
});
