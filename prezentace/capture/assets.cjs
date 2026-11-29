// Grafika k videím v barvách a písmu aplikace (globals.css, docs/24): úvodní karta „S námi“ a rámeček tabletu.
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");
const R = path.resolve(__dirname, "../..");
const OUT = path.resolve(__dirname, "../out/build");
// písmo jako data URL (stránka ze setContent nesmí číst file://), obě sady znaků (latin + latin-ext kvůli háčkům)
const FONT_DIR = R + "/web/node_modules/@fontsource-variable/atkinson-hyperlegible-next";
const fontCss = fs.readFileSync(FONT_DIR + "/wght.css", "utf8")
  .replace(/font-family: '[^']+'/g, "font-family: A")
  .replace(/url\(\.\/files\/([^)]+)\)/g, (_, f) => `url(data:font/woff2;base64,${fs.readFileSync(FONT_DIR + "/files/" + f).toString("base64")})`);
const logo = fs.readFileSync(R + "/ClinicFlow-brand-assets/svg/logo-horizontal-light.svg", "utf8");
const base = `${fontCss}
*{margin:0;box-sizing:border-box} body{width:1920px;height:1080px;font-family:A,sans-serif;color:#0E1A33;overflow:hidden}`;
const pages = {
  // úvodní karta: bílé pozadí jako aplikace, velké heslo, logo, noční pás (podpis značky)
  "title.png": `<style>${base} body{background:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:56px}
    h1{font-size:190px;font-weight:800;letter-spacing:-4px} .logo svg{height:84px;width:auto}
    .strip{display:flex;gap:10px} .strip i{width:26px;height:40px;border-radius:5px;background:#1E4BB8}</style>
    <div class="logo">${logo}</div><h1>S námi</h1><div class="strip">${"<i></i>".repeat(30)}</div>`,
  // pozadí s rámečkem tabletu (otvor 1240×862 na pozici 340,109) a popiskem
  "tablet-bg.png": `<style>${base} body{background:#F4F6F9}
    .ipad{position:absolute;left:300px;top:69px;width:1320px;height:942px;border-radius:56px;background:#0E1A33}
    .scr{position:absolute;left:340px;top:109px;width:1240px;height:862px;border-radius:14px;background:#fff}</style>
    <div class="ipad"></div><div class="scr"></div>`,
  "ff.png": `<style>${base} body{background:transparent;width:260px;height:96px}
    div{width:260px;height:96px;border-radius:20px;background:#1E4BB8;color:#fff;font-size:54px;font-weight:800;display:flex;align-items:center;justify-content:center;gap:14px}</style>
    <div>▶▶ 4×</div>`,
};
(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const b = await chromium.launch();
  for (const [name, html] of Object.entries(pages)) {
    const small = name === "ff.png";
    const p = await b.newPage({ viewport: small ? { width: 260, height: 96 } : { width: 1920, height: 1080 } });
    await p.setContent(`<!doctype html><html lang="cs"><head><meta charset="utf-8"></head><body>${html}</body></html>`);
    await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(300);
    await p.screenshot({ path: path.join(OUT, name), omitBackground: small });
    await p.close();
  }
  await b.close();
  console.log("ok");
})();
