// Boxy první zprávy ve schránkách NIS (pro animaci příchodu), zapíše do layout.json
import { createRequire } from "node:module";
import fs from "node:fs";
const { chromium } = createRequire(import.meta.url)("../../tests/e2e/node_modules/playwright/index.js");
const L = new URL("../video/public/cap/layout.json", import.meta.url);
const layout = JSON.parse(fs.readFileSync(L, "utf8"));
const b = await chromium.launch();
const p = await (await b.newContext({ viewport: { width: 1920, height: 1080 } })).newPage();
await p.goto("http://localhost:3000/prihlaseni"); await p.getByTestId("quick-lekar").click(); await p.waitForURL((u) => !u.pathname.startsWith("/prihlaseni"));
await p.goto("http://localhost:3000/integrace"); await p.locator("pre").first().waitFor({ timeout: 30000 }); await p.waitForTimeout(1500);
for (const [k, h] of [["a1", "x-application/hl7-v2+er7"], ["b1", "application/fhir+json"]]) {
  const box = p.getByText(h).first().locator("xpath=ancestor::*[.//pre][1]");
  const bb = await box.boundingBox();
  layout["nis/inboxes"].boxes[k] = { x: Math.round(bb.x), y: Math.round(bb.y), w: Math.round(bb.width), h: Math.round(bb.height) };
  console.log(k, layout["nis/inboxes"].boxes[k], (await box.innerText()).slice(0, 60).replace(/\n/g, " | "));
}
fs.writeFileSync(L, JSON.stringify(layout, null, 1));
await b.close();
