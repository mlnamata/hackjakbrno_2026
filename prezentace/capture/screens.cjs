// Obrazovky aplikace pro deck (prezentace/deck/img): nejdřív připraví data (zpráva do obou NIS, soubor ve složce,
// zprávy s přílohami), pak vyfotí stránky. Spuštění: node prezentace/capture/screens.cjs [BASE_URL]
const { chromium } = require("playwright");
const path = require("path");
const fs = require("fs");
const BASE = process.argv[2] || "http://localhost:3000";
const OUT = path.resolve(__dirname, "../deck/img");
const R = path.resolve(__dirname, "../..");
const PNG = fs.readFileSync(R + "/tests/e2e/specs/fixtures-maska.png");

(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  const p = await ctx.newPage();
  await p.goto(BASE + "/prihlaseni"); await p.waitForLoadState("networkidle");
  await p.getByLabel("Přihlašovací jméno").fill(process.env.DOCTOR_USER || "lekar");
  await p.getByLabel("Heslo").fill(process.env.DOCTOR_PW || "pw");
  await p.getByRole("button", { name: "Přihlásit", exact: true }).click();
  await p.waitForURL((u) => !u.pathname.startsWith("/prihlaseni"));
  const api = (m, u, o = {}) => p.request[m](BASE + "/api/v1" + u, o).then((r) => r.json()).catch(() => null);

  // data: zpráva S001 → NIS-A i NIS-B
  const rep = await api("post", "/reports", { data: { patient_id: "S001", template: "pg" } });
  if (rep?.id) {
    await api("post", `/reports/${rep.id}/finalize`, { data: { signed_by: "MUDr. Nováková", confirm_incomplete: true } });
    await api("post", `/reports/${rep.id}/send`, { data: { nis: "nis-a" } });
    await api("post", `/reports/${rep.id}/send`, { data: { nis: "nis-b" } });
  }
  // data: soubor ve složce S001
  await api("post", "/patients/S001/files", { multipart: { file: { name: "ORL_nalez.txt", mimeType: "text/plain", buffer: Buffer.from("ORL vyšetření: hypertrofie tonzil, septum bez deviace. Indikace PAP bez překážek.") } } });
  // data: pacient S011 píše s fotkou, sestra odpoví s PDF
  const app = await api("get", "/patients/S011/app");
  const tok = app?.token;
  const th = await (await p.request.post(`${BASE}/api/v1/patient-app/${tok}/threads`, { data: { topic: "maska", text: "Dobrý den, maska mi tlačí na kořeni nosu, posílám fotku." } })).json();
  await p.request.post(`${BASE}/api/v1/patient-app/${tok}/threads/${th.id}/attachment`, { multipart: { file: { name: "maska.png", mimeType: "image/png", buffer: PNG }, text: "Otlak na nose" } });
  await p.request.post(`${BASE}/api/v1/threads/${th.id}/attachment`, { multipart: { file: { name: "Navod_nasazeni_masky.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n") }, text: "Posíláme návod, jak masku nasadit. Přijďte prosím ve čtvrtek, vyměníme velikost.", author_label: "Sestra Dvořáková" } });

  const shots = [
    ["prehled.png", "/", null],
    ["pomucky.png", "/pomucky", null],
    ["vysledkovy-list.png", "/pacienti/S001/vysetreni/S001-psg-20261110", '[data-testid="study-sheet-psg"]'],
    ["integrace.png", "/integrace", null],
    ["slozka.png", "/pacienti/S001/slozka", null],
    ["kalendar.png", "/kalendar", null],
    ["zpravy.png", `/zpravy-pacientu?patient=S011&thread=${th.id}`, null],
    ["pacient-detail.png", "/pacienti/S001", null],
  ];
  for (const [name, url, sel] of shots) {
    await p.goto(BASE + url); await p.waitForLoadState("networkidle"); await p.waitForTimeout(1500);
    if (sel) await p.locator(sel).screenshot({ path: path.join(OUT, name) });
    else await p.screenshot({ path: path.join(OUT, name) });
    console.log("ok", name);
  }
  // telefon pacienta
  const ph = await (await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true })).newPage();
  for (const [name, url] of [["app-pacient.png", `/pacient/${tok}`], ["app-hodnoty.png", `/pacient/${tok}/hodnoty`], ["app-zpravy.png", `/pacient/${tok}/zpravy`]]) {
    await ph.goto(BASE + url); await ph.waitForLoadState("networkidle"); await ph.waitForTimeout(1200);
    if (name === "app-zpravy.png") { await ph.getByRole("button").filter({ hasText: "Maska a pomůcky" }).first().click(); await ph.waitForTimeout(1200); }
    await ph.screenshot({ path: path.join(OUT, name) });
    console.log("ok", name);
  }
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
