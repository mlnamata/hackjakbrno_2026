// Kontrola decku a PDF záloha: node prezentace/capture/deck-check.mjs [pdf]
// Bez argumentu: snímky slidů s klipy po 3 s přehrávání → prezentace/capture/explore/deck-*.png
// S „pdf“: prezentace/deck/ClinicFlow-deck.pdf, videa nahrazená jejich posterem (poslední snímek).
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
const { chromium } = createRequire(import.meta.url)("../../tests/e2e/node_modules/playwright/index.js");
const HERE = path.dirname(fileURLToPath(import.meta.url));
const DECK = pathToFileURL(path.join(HERE, "../deck/index.html")).href;
const b = await chromium.launch();
const p = await (await b.newContext({ viewport: { width: 1920, height: 1080 } })).newPage();
if (process.argv[2] === "pdf") {
  await p.goto(DECK);
  await p.evaluate(() => document.querySelectorAll("video").forEach((v) => {
    const img = document.createElement("img"); img.src = v.getAttribute("poster"); img.className = v.className; v.replaceWith(img);
  }));
  await p.evaluate(() => Promise.all([...document.images].map((i) => i.decode().catch(() => {}))));
  await p.emulateMedia({ media: "print" });
  await p.pdf({ path: path.join(HERE, "../deck/ClinicFlow-deck.pdf"), width: "1920px", height: "1080px", printBackground: true });
  console.log("PDF hotovo");
} else {
  await p.goto(DECK);
  const n = await p.evaluate(() => [...document.querySelectorAll(".slide")].map((s, i) => (s.querySelector("video.clip") ? i + 1 : 0)).filter(Boolean));
  for (const i of n) {
    await p.goto(`${DECK}#${i}`); await p.reload();
    await p.waitForTimeout(3000);
    const st = await p.evaluate(() => { const v = document.querySelector(".slide.on video"); return v ? `${v.currentTime.toFixed(1)}s ${v.paused ? "stojí" : "hraje"}` : "?"; });
    await p.screenshot({ path: path.join(HERE, `explore/deck-${i}.png`) });
    console.log("slide", i, st);
  }
}
await b.close();
