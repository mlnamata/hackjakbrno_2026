// Snímek každého slidu decku (všechny kroky odkryté) → prezentace/capture/explore/slides/NN.png + arch sheet.png
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
const { chromium } = createRequire(import.meta.url)("../../tests/e2e/node_modules/playwright/index.js");
const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, "explore/slides"); fs.mkdirSync(OUT, { recursive: true });
const DECK = pathToFileURL(path.join(HERE, "../deck/index.html")).href;
const b = await chromium.launch();
const p = await (await b.newContext({ viewport: { width: 1920, height: 1080 } })).newPage();
await p.goto(DECK);
const n = await p.evaluate(() => document.querySelectorAll(".slide").length);
for (let i = 1; i <= n; i++) {
  await p.goto(`${DECK}#${i}`); await p.reload();
  await p.evaluate(() => { document.querySelectorAll(".slide.on .step").forEach((e) => e.classList.add("show")); document.querySelectorAll(".slide.on video").forEach((v) => { v.pause(); v.currentTime = Math.max(0, v.duration - 0.05 || 0); }); });
  await p.waitForTimeout(900);
  await p.screenshot({ path: path.join(OUT, `${String(i).padStart(2, "0")}.png`) });
}
console.log(n, "slidů");
await b.close();
