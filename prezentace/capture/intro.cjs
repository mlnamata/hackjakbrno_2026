// Úvodní video „S námi“ (prezentace/02 §1): nahraje tablet pacienta a přehled lékaře naráz.
// Spuštění: node prezentace/capture/intro.cjs [BASE_URL] (výchozí http://localhost:3000), hesla v env DOCTOR_PW.
// Výstup: prezentace/out/raw/tablet.webm, doctor.webm, timeline.json (časy kroků v ms od začátku každé nahrávky).
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");
const BASE = process.argv[2] || "http://localhost:3000";
const OUT = path.resolve(__dirname, "../out/raw");
fs.mkdirSync(OUT, { recursive: true });

(async () => {
  const b = await chromium.launch();
  const t = {};
  // lékař 1920×1080 (přehled), tablet 1180×820 (iPad na šířku)
  const docCtx = await b.newContext({ viewport: { width: 1920, height: 1080 }, recordVideo: { dir: OUT, size: { width: 1920, height: 1080 } } });
  const doc = await docCtx.newPage();
  const docStart = Date.now();
  await doc.goto(BASE + "/prihlaseni"); await doc.waitForLoadState("networkidle");
  await doc.getByLabel("Přihlašovací jméno").fill(process.env.DOCTOR_USER || "lekar");
  await doc.getByLabel("Heslo").fill(process.env.DOCTOR_PW || "pw");
  await doc.getByRole("button", { name: "Přihlásit", exact: true }).click();
  await doc.waitForURL((u) => !u.pathname.startsWith("/prihlaseni"));
  await doc.goto(BASE + "/"); await doc.waitForLoadState("networkidle"); await doc.waitForTimeout(6000); // toast: první načtení nastaví výchozí stav
  t.docReady = Date.now() - docStart;
  const s = await (await doc.request.post(BASE + "/api/v1/kiosk/sessions", { data: { patient_id: process.env.PATIENT || "S001" } })).json();

  const tabCtx = await b.newContext({ viewport: { width: 1180, height: 820 }, hasTouch: true, recordVideo: { dir: OUT, size: { width: 1180, height: 820 } } });
  const tab = await tabCtx.newPage();
  const tabStart = Date.now();
  await tab.goto(BASE + s.url); await tab.waitForLoadState("networkidle"); await tab.waitForTimeout(600);
  t.tabIntro = Date.now() - tabStart;
  await tab.getByRole("button", { name: "Začít" }).click();
  t.fillStart = Date.now() - tabStart;
  const answers = [1, 2, 1, 3, 0, 2, 1, 2];
  for (const a of answers) { await tab.getByTestId(`ess-answer-${a}`).click(); await tab.waitForTimeout(500); }
  await tab.getByLabel("Výška (cm)").fill("158"); await tab.waitForTimeout(250);
  await tab.getByLabel("Váha (kg)").fill("74"); await tab.waitForTimeout(400);
  await tab.getByRole("button", { name: /Dál/ }).click();
  await tab.getByTestId("tablet-submit").waitFor(); await tab.waitForTimeout(500);
  t.fillEnd = Date.now() - tabStart;
  const box = await tab.getByTestId("tablet-submit").boundingBox();
  t.submitBox = box;
  t.submitClick = Date.now() - tabStart;
  await tab.getByTestId("tablet-submit").click();
  const submitWall = Date.now();
  await tab.getByTestId("tablet-done").waitFor({ timeout: 20000 });
  t.done = Date.now() - tabStart;
  await tab.waitForTimeout(1500);
  await tabCtx.close();

  await doc.getByTestId("submission-toast").first().waitFor({ timeout: 20000 });
  t.toast = Date.now() - docStart;
  t.toastBox = await doc.getByTestId("submission-toast").first().boundingBox();
  t.docAtSubmit = submitWall - docStart;
  await doc.waitForTimeout(3500);
  t.docEnd = Date.now() - docStart;
  await docCtx.close();
  await b.close();
  // přejmenovat nahrávky podle kontextu
  const vids = fs.readdirSync(OUT).filter((f) => f.endsWith(".webm")).map((f) => ({ f, m: fs.statSync(path.join(OUT, f)).mtimeMs })).sort((a, b) => a.m - b.m);
  fs.writeFileSync(path.join(OUT, "timeline.json"), JSON.stringify({ ...t, files: vids.map((v) => v.f) }, null, 1));
  console.log(JSON.stringify(t));
})().catch((e) => { console.error(e); process.exit(1); });
