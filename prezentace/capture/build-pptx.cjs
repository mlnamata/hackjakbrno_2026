// PowerPoint verze světlého decku (prezentace/deck/svetla.html): node prezentace/capture/build-pptx.cjs <node_modules s pptxgenjs a sharp>
// Výstup: prezentace/deck/ClinicFlow-prezentace.pptx. Videa vložená (media/), spouští se sama; počítadlo pacientů
// je 5 slidů s přechodem Morph (nápis oboru projede přes slide, číslo se přičte). Barvy a písma jsou v motivu.
const path = require("node:path");
const fs = require("node:fs");
const NM = process.argv[2] || path.join(__dirname, "node_modules");
const pptxgen = require(path.join(NM, "pptxgenjs"));
const sharp = require(path.join(NM, "sharp"));
const DECK = path.join(__dirname, "../deck");
const OUT = path.join(DECK, "ClinicFlow-prezentace.pptx");

const HEX = { ink: "0E1A33", muted: "5B6782", line: "DDE3EC", surface: "F4F6F9", soft: "E8EEF9", soft2: "D3DCEC",
  primary: "1E4BB8", ai: "6B3FC4", aiSoft: "F1ECFA", ok: "15703F", okSoft: "E7F4EC", warn: "9A5300", warnSoft: "FBF1E4", white: "FFFFFF", pale: "C9D8FF" };
const THEME = { name: "ClinicFlow", headFontFace: "Atkinson Hyperlegible Next", bodyFontFace: "Atkinson Hyperlegible Next",
  colors: { dk1: HEX.ink, lt1: HEX.white, dk2: HEX.muted, lt2: HEX.surface, accent1: HEX.primary, accent2: HEX.ai, accent3: HEX.ok,
    accent4: HEX.warn, accent5: HEX.soft, accent6: HEX.line, hlink: HEX.primary, folHlink: HEX.ai } };
const MONO = "Atkinson Hyperlegible Mono";

// 1920×1080 px návrh → palce (13,333 × 7,5) a body písma
const W = 13.333, H = 7.5, K = W / 1920;
const px = (v) => +(v * K).toFixed(3);
const fpt = (v) => Math.round(v * 0.5);

// ---------- grafika značky jako PNG ----------
const SYM = (fill = "#1E4BB8", fg = "#fff") => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" rx="104" fill="${fill}"/>
<path d="M 68 286 L 116 286 L 144 220 L 172 286 L 216 140 L 260 378 L 298 286 L 444 286" stroke="${fg}" stroke-width="26" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
<path d="M344 153Q349 173 369 178Q349 183 344 203Q339 183 319 178Q339 173 344 153Z" fill="${fg}"/><path d="M388 131Q391.5 144.5 405 148Q391.5 151.5 388 165Q384.5 151.5 371 148Q384.5 144.5 388 131Z" fill="${fg}"/>
<path d="M388 192Q391 203 402 206Q391 209 388 220Q385 209 374 206Q385 203 388 192Z" fill="${fg}"/></svg>`;
const STAR = "M20 0Q24 16 40 20Q24 24 20 40Q16 24 0 20Q16 16 20 0Z";
const STARS = (c) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 200" fill="${c}">
<path transform="translate(0 40) scale(2.25)" d="${STAR}"/><path transform="translate(120 0) scale(1.35)" d="${STAR}"/><path transform="translate(130 110) scale(1.1)" d="${STAR}"/></svg>`;
const EKG = (c, w = 6, op = 1) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1920 300"><path d="M0 170 L640 170 L690 170 L720 110 L752 170 L800 20 L852 280 L892 170 L1920 170"
 fill="none" stroke="${c}" stroke-opacity="${op}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const ICON = (d, c = "#1E4BB8") => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="${c}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const ICONS = {
  moon: '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z"/>',
  drop: '<path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11Z"/>',
  pulse: '<path d="M3 12h4l2-5 4 10 2-5h6"/>',
  server: '<rect x="3" y="4" width="18" height="7" rx="2"/><rect x="3" y="13" width="18" height="7" rx="2"/><path d="M7 7.5h.01M7 16.5h.01"/>',
  monitor: '<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8M12 17v4"/>',
  plug: '<path d="M9 7V3M15 7V3M7 7h10v4a5 5 0 0 1-10 0V7ZM12 16v5"/>',
  hospital: '<path d="M3 21h18M5 21V7l7-4 7 4v14M9 21v-6h6v6M10 9h4M12 7v4"/>',
  cloud: '<path d="M7 18a5 5 0 0 1-.6-10A6 6 0 0 1 18 9a4.5 4.5 0 0 1-1 9Z"/>',
  check: '<path d="M5 12l5 5L20 7"/>',
};
const STRIP = (lit, on, off, n = 30) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n * 20 - 8} 26">${
  Array.from({ length: n }, (_, i) => `<rect x="${i * 20}" y="0" width="12" height="26" rx="3" fill="${i < lit ? on : off}"/>`).join("")}</svg>`;
const TICK = (miss) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1492 92">${Array.from({ length: 30 }, (_, i) => miss.includes(i)
  ? `<rect x="${i * 50 + 1.5}" y="1.5" width="35" height="89" rx="8" fill="#fff" stroke="#9A5300" stroke-width="3" stroke-dasharray="9 6"/>`
  : `<rect x="${i * 50}" y="0" width="38" height="92" rx="8" fill="#1E4BB8"/>`).join("")}</svg>`;
const png = async (svg, w) => "image/png;base64," + (await sharp(Buffer.from(svg)).resize({ width: w }).png().toBuffer()).toString("base64");
const file64 = (p) => "data:image/png;base64," + fs.readFileSync(p).toString("base64");
const imgData = (p) => "image/png;base64," + fs.readFileSync(p).toString("base64");

(async () => {
  const G = {
    sym: await png(SYM(), 512), symW: await png(SYM("#FFFFFF", "#1E4BB8"), 512), symFaint: await png(SYM("#E3E9F4", "#F4F6F9"), 900),
    stars: await png(STARS("#1E4BB8"), 480), starsL: await png(STARS("#B9C8E6"), 240), starsW: await png(STARS("#FFFFFF"), 480),
    ekg: await png(EKG("#D3DCEC"), 1920), ekgW: await png(EKG("#FFFFFF", 6, 0.3), 1920),
    tick: await png(TICK([6, 13, 14, 15, 22]), 1492),
  };
  for (const k of Object.keys(ICONS)) { G["i_" + k] = await png(ICON(ICONS[k]), 256); G["iw_" + k] = await png(ICON(ICONS[k], "#FFFFFF"), 256); }
  G.i_okcheck = await png(ICON(ICONS.check, "#15703F"), 256);

  const pres = new pptxgen();
  pres.layout = "LAYOUT_WIDE";
  pres.title = "ClinicFlow · Digitální spánkové centrum";
  pres.author = "tým Korex";
  pres.company = "Hack jak Brno 2026";
  pres.theme = { headFontFace: THEME.headFontFace, bodyFontFace: THEME.bodyFontFace };
  const C = pres.SchemeColor;

  // ---------- layouty: plocha + pata (logo, číslo slidu); noční pás kreslí každý slide sám (průběh) ----------
  const foot = (white) => [
    { image: { x: px(150), y: px(1013), w: px(34), h: px(34), data: white ? G.symW : G.sym, altText: "logo ClinicFlow" } },
    { text: { text: "ClinicFlow", options: { x: px(196), y: px(1006), w: px(200), h: px(48), margin: 0, fontSize: 15, bold: true, color: white ? C.background1 : C.text1, valign: "middle" } } },
  ];
  const num = (white) => ({ x: px(1640), y: px(1006), w: px(130), h: px(48), fontFace: MONO, fontSize: 10, color: white ? HEX.white : HEX.muted, align: "right", valign: "middle" });
  const L = (title, bg, white, withFoot = true) => pres.defineSlideMaster({ title, background: { color: bg },
    objects: withFoot ? foot(white) : [], ...(withFoot ? { slideNumber: num(white) } : {}) });
  L("CF bílá", HEX.white, false);
  L("CF plocha", HEX.surface, false);
  L("CF aplikace", HEX.soft, false);
  L("CF modrá", HEX.primary, true);
  L("CF titul", HEX.white, false, false);
  L("CF video", HEX.soft, false, false);

  let total = 0; const strips = []; // pás se doplní až známe počet slidů
  const add = (master, section, notes) => {
    if (section) pres.addSection({ title: section });
    const s = pres.addSlide({ masterName: master, sectionTitle: add.sec = section || add.sec });
    if (notes) s.addNotes(notes);
    if (!["CF titul", "CF video"].includes(master)) strips.push({ s, n: ++total, white: master === "CF modrá" }); else total++;
    return s;
  };
  const T = (s, text, o) => s.addText(text, { isTextBox: true, margin: 0, fontFace: THEME.headFontFace, color: C.text1, ...o });
  const center = (s, text, y, h, size, o = {}) => T(s, text, { x: px(100), y: px(y), w: px(1720), h: px(h), fontSize: size, bold: true, align: "center", valign: "middle", ...o });
  const lab = (s, text, x, y, w, o = {}) => T(s, text.toUpperCase(), { x: px(x), y: px(y), w: px(w), h: px(40), fontFace: MONO, fontSize: 15, charSpacing: 1.5, color: C.accent1, ...o });
  const pill = (s, text, cy) => {
    const w = 90 + text.length * 25;
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: px(960 - w / 2), y: px(cy - 28), w: px(w), h: px(56), rectRadius: px(28), fill: { color: C.accent5 }, line: { color: C.accent5 }, objectName: "štítek" });
    s.addShape(pres.shapes.OVAL, { x: px(960 - w / 2 + 24), y: px(cy - 7), w: px(14), h: px(14), fill: { color: C.accent1 }, line: { color: C.accent1 } });
    lab(s, text, 960 - w / 2 + 48, cy - 20, w - 56);
  };
  const src = (s, text) => T(s, text, { x: px(150), y: px(930), w: px(1620), h: px(40), fontFace: MONO, fontSize: 10, color: C.text2 });
  const todo = (s, text, cy, w = 640) => T(s, text, { x: px(960 - w / 2), y: px(cy - 32), w: px(w), h: px(64), fontFace: MONO, fontSize: 14, color: C.accent4, align: "center", valign: "middle",
    fill: { color: HEX.warnSoft }, line: { color: HEX.warn, width: 2, dashType: "dash" }, rectRadius: px(12), shape: pres.shapes.ROUNDED_RECTANGLE, objectName: "doplní tým" });
  const ekg = (s, y, white) => s.addImage({ data: white ? G.ekgW : G.ekg, x: 0, y: px(y), w: W, h: px(300), altText: "", objectName: "EKG vlna" });
  const stars = (s, x, y, w, kind = "stars") => s.addImage({ data: G[kind], x: px(x), y: px(y), w: px(w), h: px(w * 200 / 240), altText: "", objectName: "hvězdy" });
  const logo = (s, cx, cy, size, white = false) => { // symbol + wordmark, vycentrováno
    const ww = size * 5.1, x0 = cx - (size * 1.15 + size * 0.23 + ww) / 2;
    s.addImage({ data: white ? G.symW : G.sym, x: px(x0), y: px(cy - size * 0.575), w: px(size * 1.15), h: px(size * 1.15), altText: "logo ClinicFlow" });
    T(s, "ClinicFlow", { x: px(x0 + size * 1.38), y: px(cy - size * 0.7), w: px(ww), h: px(size * 1.4), fontSize: fpt(size), bold: true, valign: "middle", color: white ? C.background1 : C.text1, charSpacing: -1 });
  };
  const card = (s, x, y, w, h, o = {}) => s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: px(x), y: px(y), w: px(w), h: px(h), rectRadius: px(16),
    fill: { color: o.fill || C.background1 }, line: { color: o.line || C.accent6, width: o.lw || 1.5, ...(o.dash ? { dashType: "dash" } : {}) }, objectName: o.name || "karta" });
  const iconBox = (s, icon, x, y, size = 64) => {
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: px(x), y: px(y), w: px(size), h: px(size), rectRadius: px(12), fill: { color: C.accent5 }, line: { color: C.accent5 } });
    s.addImage({ data: G["i_" + icon], x: px(x + size * 0.22), y: px(y + size * 0.22), w: px(size * 0.56), h: px(size * 0.56), altText: "" });
  };
  const video = async (s, file, poster, x, y, w, h, label) => {
    s.addMedia({ type: "video", path: path.join(DECK, file), x: px(x), y: px(y), w: px(w), h: px(h), cover: file64(path.join(DECK, poster)), objectName: label });
  };

  // ---------- 1: titul ----------
  let s = add("CF titul", "Úvod", "(ticho, nádech)");
  lab(s, "tým Korex · Hack jak Brno 2026 · výzva FN Brno", 100, 80, 1720, { align: "center", color: C.text2 });
  stars(s, 1480, 150, 240);
  logo(s, 960, 470, 140);
  center(s, "Digitální spánkové centrum", 600, 70, 22, { color: C.accent1 });
  ekg(s, 700);

  // 2: dnes
  s = add("CF plocha", null, "Dnes pacient vyplní dotazník na papír. Sestra ho přepíše. Výsledky z přístroje se vytisknou a přepíšou znovu. A pak to celé pošlete pojišťovně. 20 minut na pacienta, 1 200 hodin ročně.");
  pill(s, "dnes", 230);
  center(s, [{ text: "Papír. ", options: {} }, { text: "Přepis.", options: { color: C.text2, breakLine: true } }, { text: "Pojišťovna.", options: {} }], 290, 380, 90, { lineSpacingMultiple: 0.95 });
  center(s, [{ text: "20 minut", options: { bold: true } }, { text: " na pacienta · ", options: { bold: false, color: C.text2 } }, { text: "1 200 hodin", options: { bold: true } }, { text: " ročně", options: { bold: false, color: C.text2 } }], 700, 70, 22);
  src(s, "zdroj: konzultace FN Brno, 27. 11. 2026");

  // 3: Korex
  s = add("CF bílá", null, "Jsme tým Korex. Tohle je ClinicFlow. Co tedy měníme?");
  center(s, "Jsme Korex.", 300, 140, 58);
  logo(s, 960, 520, 72);
  center(s, "Co tedy měníme?", 620, 90, 32, { color: C.accent1 });

  // 4: úvodní video
  s = add("CF video", null, "Ode dnes to začne s námi. Pacient vyplní dotazník na tabletu, odešle, a lékař ho má v přehledu dřív, než si sedne.");
  await video(s, "media/intro.mp4", "media/intro-poster.png", 0, 0, 1920, 1080, "úvodní video");

  // 4b: pokračování intra, začíná jeho posledním snímkem (přehled bez notifikace)
  s = add("CF video", null, "A lékaři v tu chvíli vyskočí upozornění. Jedním klikem je v kartě pacientky a vidí všechny její dotazníky vedle sebe, otázku po otázce. Dnes 15 bodů, minule 8: změnu pozná na první pohled.");
  await video(s, "media/intro2.mp4", "media/intro2-poster.png", 0, 0, 1920, 1080, "pokračování úvodního videa");

  // 5: údaj vznikne jednou
  s = add("CF plocha", null, "Shrnu to: místo papíru tablet, místo přepisu import, místo ručního hlídání upozornění.");
  center(s, [{ text: "Údaj vznikne " }, { text: "jednou.", options: { color: C.accent1 } }], 150, 150, 58);
  card(s, 150, 360, 790, 400, { fill: C.background1 });
  s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: px(980), y: px(360), w: px(790), h: px(400), rectRadius: px(16), fill: { color: C.accent1 }, line: { color: C.accent1 }, objectName: "s ClinicFlow" });
  lab(s, "dnes", 200, 400, 600, { color: C.text2 });
  lab(s, "s ClinicFlow", 1030, 400, 600, { color: HEX.pale });
  ["papírový dotazník", "přepis výsledků", "telefonování"].forEach((t, i) => T(s, t, { x: px(200), y: px(470 + i * 90), w: px(700), h: px(70), fontSize: 23, bold: true, color: C.text2, strike: "sngStrike" }));
  ["tablet a skóre hned", "import z přístroje", "upozornění samo"].forEach((t, i) => {
    s.addImage({ data: G.iw_check, x: px(1030), y: px(482 + i * 90), w: px(44), h: px(44), altText: "" });
    T(s, t, { x: px(1095), y: px(470 + i * 90), w: px(640), h: px(70), fontSize: 23, bold: true, color: C.background1 });
  });

  // 6: Děkuji
  s = add("CF modrá", null, "Děkuji za pozornost. … Nebo ještě chvilku?");
  center(s, "Děkuji za pozornost.", 330, 150, 58, { color: C.background1 });
  center(s, "…nebo ještě chvilku?", 500, 90, 32, { color: HEX.pale });
  ekg(s, 720, true);

  // ---------- funkce s klipy ----------
  const FEAT = [
    ["Pomůcky a\u00A0ePoukaz", "Maska, filtry, hadice. Nárok pohlídá systém.", "pomucky", "pomůcky", ["ePoukaz", "nárok VZP", "SMS pacientovi"], "Pomůcky a ePoukaz: sestra vybere masku nebo filtry, vystaví ePoukaz a pacient dostane zprávu, že jsou připravené."],
    ["Nový dotazník", "Pacient odešle, lékař vidí změnu otázku po otázce.", "dotaznik", "přehled", ["notifikace", "karta pacienta", "porovnání dotazníků"], "Pacient vyplní dotazník na tabletu a lékaři na Přehledu hned vyskočí upozornění. Jedním klikem je v kartě pacienta a vidí všechny dotazníky vedle sebe, otázku po otázce, takže změnu pozná na první pohled."],
    ["Upozornění", "3 noci bez přístroje a lékař to ví.", "upozorneni", "přehled", ["worklist", "adherence PAP", "telefon pacienta"], "Upozornění: tři noci bez přístroje a lékař to má ve worklistu, pacient v telefonu."],
    ["Aplikace pacienta", "Hodnoty, upozornění a zprávy v telefonu.", "aplikace", "aplikace pacienta", ["bez instalace", "moje noci", "pomůcky"], "Aplikace pacienta: svoje hodnoty, upozornění, pomůcky a zprávy sestře na jednom místě."],
    ["Výsledky bez přepisu", "Export z přístroje rovnou do vašeho formuláře.", "vysledky", "vyšetření", ["Nox · PSG · PG", "pacient podle RČ", "list FN Brno"], "Výsledky vyšetření se nepřepisují. Nahrajete export z přístroje, systém najde pacienta podle rodného čísla a vznikne kompletní výsledkový list, stejný jako váš formulář."],
    ["1 zpráva,\n2\u00A0systémy", "AMIS dnes, nový NIS zítra. Mění se jen konektor.", "nis", "zprávy", ["AI návrh textu", "podpis lékaře", "konektor NIS"], "Jedna zpráva odejde do dnešního AMIS i do budoucího systému. Výměna nemocničního systému je výměna jednoho konektoru."],
    ["Složka pacienta", "PDF, fotka i sken na jednom místě, uložené ve FHIR.", "slozka", "složka", ["FHIR DocumentReference", "AI čtení skenu", "převod na data"], "Složka pacienta: všechno na jednom místě. PDF, fotka, sken, všechno se uloží do našeho FHIR a text se z toho vytáhne."],
    ["Zprávy s\u00A0pacientem", "Fotka od pacienta, PDF od sestry, ověřená identita.", "zpravy", "zprávy s pacientem", ["místo WhatsAppu", "přílohy", "AI návrh odpovědi"], "V ClinicFlow píše pacient sestře přímo, i s fotkou, s ověřenou identitou, ne přes WhatsApp. A všechno zůstane ve složce pacienta.", "místo WhatsAppu"],
    ["Kalendář", "Kontrola domluvená na pár kliků, pacient dostane SMS.", "kalendar", "kalendář", ["výběr pacienta", "SMS připomínka", "bez telefonování"], "Domluvit kontrolu? Kalendář s výběrem pacienta, bez telefonování.", "bez telefonování"],
  ];
  const feat = async (i, section) => {
    const [title, sub, clip, url, tags, notes, label] = FEAT[i];
    const s = add("CF aplikace", section, notes);
    stars(s, 60, 60, 110, "starsL");
    T(s, [{ text: String(i + 1).padStart(2, "0"), options: { fontSize: 30, bold: true, color: C.accent1 } }, { text: "  / 09", options: { fontSize: 15, color: C.text2 } }],
      { x: px(150), y: px(250), w: px(520), h: px(70), fontFace: MONO, valign: "bottom" });
    lab(s, label || "co dalšího umí", 150, 340, 600);
    T(s, title, { x: px(150), y: px(390), w: px(560), h: px(250), fontSize: 46, bold: true, valign: "top", lineSpacingMultiple: 0.95, fit: "none" });
    T(s, sub, { x: px(150), y: px(650), w: px(560), h: px(120), fontSize: 20, color: C.text2, valign: "top" });
    let tx = 150, ty = 790;
    for (const t of tags) {
      const ai = t.startsWith("AI"), w = 40 + t.length * 15;
      if (tx + w > 720) { tx = 150; ty += 62; }
      T(s, t, { x: px(tx), y: px(ty), w: px(w), h: px(50), fontSize: 14, bold: true, align: "center", valign: "middle", color: ai ? C.accent2 : C.text1,
        shape: pres.shapes.ROUNDED_RECTANGLE, rectRadius: px(8), fill: { color: ai ? HEX.aiSoft : HEX.white }, line: { color: ai ? HEX.ai : HEX.soft2, width: 1.5, ...(ai ? { dashType: "dash" } : {}) }, objectName: "štítek" });
      tx += w + 14;
    }
    // okno aplikace: lišta + klip
    const X = 790, Y = 70, WW = 1044;
    card(s, X, Y, WW, 927, { line: HEX.soft2, name: "okno aplikace" });
    [0, 1, 2].forEach((k) => s.addShape(pres.shapes.OVAL, { x: px(X + 22 + k * 26), y: px(Y + 18), w: px(14), h: px(14), fill: { color: C.accent6 }, line: { color: C.accent6 } }));
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: px(X + 110), y: px(Y + 10), w: px(900), h: px(30), rectRadius: px(8), fill: { color: C.background2 }, line: { color: C.background2 } });
    s.addImage({ data: G.sym, x: px(X + 122), y: px(Y + 15), w: px(20), h: px(20), altText: "" });
    T(s, `clinicflow · ${url}`, { x: px(X + 152), y: px(Y + 10), w: px(800), h: px(30), fontFace: MONO, fontSize: 9, color: C.text2, valign: "middle" });
    s.addShape(pres.shapes.LINE, { x: px(X), y: px(Y + 50), w: px(WW), h: 0, line: { color: C.accent6, width: 1.5 } });
    await video(s, `media/clips/${clip}.mp4`, `media/clips/${clip}-poster.png`, X + 2, Y + 52, 1040, 873, title);
  };
  for (let i = 0; i < 7; i++) {
    await feat(i, i === 0 ? "Co dalšího umí" : null);
    if (i === 2) { // prahy varování si nastaví pracoviště
      s = add("CF plocha", null, "A kdy má systém varovat? To určíte vy. Po kolika nocích bez přístroje dostane pacient SMS, kdy přijde zpráva lékaři, jaká adherence nebo zbytkové AHI je už problém. Výchozí hodnoty máme podle výrobců a doporučení AASM, každé pracoviště si je nastaví podle sebe. Systém hlídá, lékař rozhoduje.");
      pill(s, "nastavíte si sami", 100);
      center(s, [{ text: "Kdy varovat, " }, { text: "určíte vy.", options: { color: C.accent1 } }], 140, 140, 58);
      card(s, 280, 300, 1360, 560, { name: "prahy varování" });
      [["SMS pacientovi", "po", "3 nocích", "bez přístroje"], ["Zpráva lékaři", "po", "5 nocích", "bez přístroje"], ["Nízká adherence", "pod", "70 %", "nocí ≥ 4 h za 30 dní"],
        ["Reziduální AHI", "nad", "10 /h", "3 noci po sobě"], ["Únik masky", "nad", "24 l/min", "3 noci po sobě"]].forEach(([a, pre, v, post], k) => {
        const y = 312 + k * 108;
        if (k) s.addShape(pres.shapes.LINE, { x: px(324), y: px(y), w: px(1272), h: 0, line: { color: HEX.line, width: 1.5 } });
        T(s, a, { x: px(324), y: px(y + 14), w: px(520), h: px(80), fontSize: 20, bold: true, valign: "middle" });
        T(s, post, { x: px(1290), y: px(y + 14), w: px(306), h: px(80), fontSize: 16, color: C.text2, valign: "middle" });
        T(s, v + "  ✎", { x: px(1036), y: px(y + 24), w: px(236), h: px(60), fontSize: 18, bold: true, color: C.accent1, align: "center", valign: "middle",
          shape: pres.shapes.ROUNDED_RECTANGLE, rectRadius: px(10), fill: { color: C.accent5 }, line: { color: HEX.soft2, width: 1.5 } });
        T(s, pre, { x: px(912), y: px(y + 14), w: px(108), h: px(80), fontSize: 16, color: C.text2, align: "right", valign: "middle" });
      });
      center(s, [{ text: "Výchozí prahy podle výrobců a AASM. ", options: { bold: false, color: C.text2 } }, { text: "Systém hlídá, lékař rozhoduje." }], 885, 70, 19);
    }
  }

  // 13: AI
  s = add("CF bílá", null, "A AI? Ano, ale jen tam, kde šetří čas: navrhne text zprávy a odpověď pacientovi, přečte sken nebo fotku a najde podobné pacienty. Pokaždé rozhoduje lékař. Skóre, AHI ani adherenci AI nepočítá, to dělá ověřený kód. A do AI nejde jméno ani rodné číslo.");
  center(s, [{ text: "AI navrhuje. ", options: { color: C.accent2 } }, { text: "Lékař rozhoduje." }], 130, 150, 54);
  [["zpráva", "Text zprávy", "návrh z dat pacienta", "lékař potvrdí"], ["chat", "Odpověď", "návrh odpovědi pacientovi", "sestra odešle"],
    ["skeny a fotky", "Přečte text", "připraví data ze skenu", "lékař ověří"], ["vyhledávání", "Podobní", "pacienti a zprávy", "lékař vybere"]].forEach(([k, b, d, who], i) => {
    const x = 150 + i * 412;
    card(s, x, 340, 380, 360, { fill: HEX.aiSoft, line: HEX.ai, lw: 2, dash: true, name: "AI karta" });
    lab(s, k, x + 34, 372, 320, { color: C.accent2, fontSize: 12 });
    T(s, b, { x: px(x + 34), y: px(420), w: px(320), h: px(70), fontSize: 24, bold: true });
    T(s, d, { x: px(x + 34), y: px(495), w: px(320), h: px(90), fontSize: 15, valign: "top" });
    s.addShape(pres.shapes.LINE, { x: px(x + 34), y: px(610), w: px(312), h: 0, line: { color: "D9CDF2", width: 1.5 } });
    T(s, who, { x: px(x + 34), y: px(625), w: px(320), h: px(50), fontSize: 15, bold: true, color: C.accent1 });
  });
  T(s, [{ text: "Skóre, AHI, adherence", options: { bold: true, color: C.accent3 } }, { text: " počítá ověřený kód s testy. Do AI nejde jméno ani RČ." }],
    { x: px(360), y: px(770), w: px(1200), h: px(80), fontSize: 17, align: "center", valign: "middle", shape: pres.shapes.ROUNDED_RECTANGLE, rectRadius: px(14), fill: { color: HEX.okSoft }, line: { color: "BFE0CC", width: 1.5 } });

  // 14–18: akt 3
  s = add("CF plocha", "Proč teď", "Ta pravěká otázka: je to dost?");
  s.addImage({ data: G.symFaint, x: px(510), y: px(90), w: px(900), h: px(900), altText: "", objectName: "symbol v pozadí" });
  center(s, "Je to dost?", 400, 230, 90);

  s = add("CF bílá", null, "Time is clicking. Každá prázdná buňka je noc bez přístroje.");
  center(s, [{ text: "Time is " }, { text: "clicking.", options: { color: C.accent1 } }], 230, 220, 90);
  s.addImage({ data: G.tick, x: px(214), y: px(500), w: px(1492), h: px(92), altText: "30 nocí, 5 bez přístroje", objectName: "noční pás" });
  lab(s, "30 nocí · každá prázdná buňka je noc bez přístroje", 100, 640, 1720, { align: "center", color: C.text2 });

  s = add("CF modrá", null, "Procitnutí.");
  stars(s, 1380, 180, 240, "starsW");
  center(s, "Procitnutí.", 400, 230, 90, { color: C.background1 });

  s = add("CF bílá", null, "(dodá člověk)");
  center(s, "Řeším svoje problémy.", 380, 150, 58);
  todo(s, "text / foto dodá tým", 600);

  s = add("CF plocha", null, "(dodá člověk)");
  center(s, "2 roky", 250, 260, 130, { color: C.accent1 });
  center(s, "s diabetem 1. typu", 520, 90, 32);
  todo(s, "ověřit a doplnit příběh (tým)", 680);

  for (let i = 7; i < 9; i++) await feat(i, null);

  // ---------- počítadlo pacientů: 5 slidů, přechod Morph ----------
  const LABELS = [["Spánková apnoe", "+ 200 000", 200000], ["Diabetes", "+ 884 503", 884503], ["Další chronická onemocnění", "+ 2 200 000", 2200000]];
  const fmt = (n) => n.toLocaleString("cs-CZ").replace(/\s/g, " ");
  const morph = [];
  for (let st = 0; st <= 4; st++) {
    const notes = ["Tím to ale nekončí. [klik]", "Začínáme spánkovou apnoí: zhruba 200 tisíc diagnostikovaných pacientů v Česku. [klik]",
      "Stejné jádro unese diabetes: dalších 884 tisíc léčených. [klik]", "A další chronická onemocnění, třeba vysoký tlak: 2,2 milionu léčených. [klik]",
      "Až 3,3 milionu pacientů. Jedno jádro, jiný modul, jakýkoli nemocniční systém. (Součet počítá člověka s více nemocemi vícekrát, proto říkat ‚až‘.)"][st];
    s = add("CF bílá", st === 0 ? "Škálování" : null, notes);
    morph.push(total);
    center(s, "Tím to nekončí.", 110, 150, 58, { objectName: "!!nadpis" });
    lab(s, "pacientů v Česku", 100, 300, 1720, { align: "center", color: C.text2, objectName: "!!popisek" });
    const sum = LABELS.slice(0, Math.min(st, 3)).reduce((a, l) => a + l[2], 0);
    center(s, (st === 4 ? "až " : "") + fmt(sum), 350, 230, 105, { color: C.accent1, objectName: "!!pocet" });
    LABELS.forEach(([name, n], k) => { // před vstupem vpravo mimo slide, aktivní uprostřed, pak vlevo mimo slide
      const pos = k + 1 === st ? "mid" : k + 1 > st ? "right" : "left";
      const w = 1840, x = pos === "mid" ? 40 : pos === "right" ? 1990 : -w - 80;
      T(s, [{ text: name + "  ", options: { fontSize: name.length > 20 ? 44 : 64, bold: true, color: C.text1 } }, { text: n, options: { fontFace: MONO, fontSize: 32, bold: true, color: C.accent1 } }],
        { x: px(x), y: px(620), w: px(w), h: px(160), align: "center", valign: "middle", objectName: `!!obor${k + 1}` });
    });
    if (st === 4) center(s, [{ text: "Spánková apnoe" }, { text: "  +  ", options: { color: C.accent1 } }, { text: "Diabetes" }, { text: "  +  ", options: { color: C.accent1 } }, { text: "Další chronická" }], 640, 100, 30, { objectName: "!!souhrn" });
    else center(s, "", 640, 100, 30, { objectName: "!!souhrn" });
    center(s, "Jedno jádro, jiný modul, jakýkoli NIS.", 800, 70, 19, { bold: false, color: C.text2, objectName: "!!podtitul" });
    src(s, "zdroje: apnoe odhad odborníků (TN.cz) · diabetes ÚZIS/ČSÚ 2024 · hypertenze ÚZIS/NRHZS 2023 · člověk s více nemocemi je v součtu vícekrát");
  }

  // ---------- lékaři: ≈ 6 000 → × 2 (Morph), pak citace prof. Ludky ----------
  const DOCS = [["52", "spánkových laboratoří"], ["≈ 500", "diabetologických ambulancí"], ["5 378", "praktických lékařů"]];
  for (let st = 0; st <= 1; st++) {
    s = add("CF bílá", null, st === 0
      ? "Kdo ty pacienty léčí? Spánkové laboratoře, diabetologové a praktičtí lékaři, kteří vedou vysoký tlak: dohromady zhruba 6 000 lékařů. A víc jich nepřibude. [klik]"
      : "ClinicFlow jim ale vrátí čas. Lékařů bude pořád stejně, ale času na pacienty dvakrát tolik. Jako by jich bylo 12 000.");
    if (st === 1) morph.push(total);
    center(s, "Kdo je léčí?", 110, 150, 58, { objectName: "!!lekari-nadpis" });
    lab(s, st === 0 ? "lékařů v Česku" : "času, jako by jich bylo", 100, 290, 1720, { align: "center", color: C.text2, objectName: "!!lekari-popisek" });
    center(s, st === 0 ? "≈ 6 000" : "≈ 12 000", 340, 220, 105, { color: C.accent1, objectName: "!!lekari-pocet" });
    DOCS.forEach(([n, t], i) => {
      const w = [420, 560, 430][i], x = [235, 685, 1275][i];
      T(s, [{ text: n + " ", options: { bold: true, color: C.text1 } }, { text: t, options: { color: C.text2 } }], { x: px(x), y: px(600), w: px(w), h: px(76), fontSize: 16, align: "center", valign: "middle",
        shape: pres.shapes.ROUNDED_RECTANGLE, rectRadius: px(12), fill: { color: HEX.surface }, line: { color: HEX.line, width: 1.5 }, objectName: `!!lekari-${i}` });
    });
    center(s, st === 1 ? [{ text: "× 2", options: { color: C.accent1 } }, { text: " času na pacienty · lékařů pořád stejně" }] : "", 720, 110, 32, { objectName: "!!lekari-x2" });
    src(s, "zdroje: Deník.cz · ÚZIS · ČSÚ/ÚZIS 2024 (ordinace PL pro dospělé) · počet pracovišť ≈ nejméně tolik lékařů");
  }
  s = add("CF plocha", null, "A nejsou to jen naše čísla. (přečíst citaci) Prof. Ondřej Ludka. Lékařů bude pořád stejně, času na pacienty dvakrát tolik.");
  pill(s, "odhad odborníka", 230);
  center(s, [{ text: "„Podle mého odhadu dokáže tato aplikace ušetřit " }, { text: "až 60 % času", options: { color: C.accent1 } }, { text: " lékaře.“" }], 300, 260, 42);
  center(s, "prof. MUDr. Ondřej Ludka, Ph.D., FESC", 580, 60, 18);
  center(s, [{ text: "Stejně lékařů. " }, { text: "2× víc času na pacienty.", options: { color: C.accent1 } }], 680, 100, 30);

  // nasazení
  s = add("CF plocha", null, "A jak rychle to nasadíte? Celý systém je jeden server v nemocnici: databáze FHIR a náš backend, spuštěné jedním příkazem. Personál i pacienti nic neinstalují, stačí prohlížeč na tabletu, počítači nebo telefonu. A na nemocniční systém se napojíme přes konektor, umíme HL7 verze 2 i FHIR. Demo běží už teď.");
  pill(s, "rychle nasaditelní", 130);
  center(s, [{ text: "Nasadíme " }, { text: "rychle.", options: { color: C.accent1 } }], 180, 140, 58);
  [["server", "1", "server v nemocnici", "databáze FHIR + backend, data zůstávají u vás", "docker compose up"],
    ["monitor", "0", "instalací", "tablet, počítač i telefon pacienta jen v prohlížeči"],
    ["plug", "1", "konektor na NIS", "HL7 v2 i FHIR, výměna systému = výměna konektoru"]].forEach(([ic, big, strong, d, code], i) => {
    const x = 175 + i * 536;
    card(s, x, 360, 500, 440);
    iconBox(s, ic, x + 44, 400, 76);
    T(s, big, { x: px(x + 44), y: px(495), w: px(400), h: px(100), fontSize: 46, bold: true, color: C.accent1 });
    T(s, strong, { x: px(x + 44), y: px(595), w: px(420), h: px(56), fontSize: 20, bold: true });
    T(s, d, { x: px(x + 44), y: px(650), w: px(420), h: px(84), fontSize: 14, color: C.text2, valign: "top" });
    if (code) T(s, code, { x: px(x + 44), y: px(738), w: px(330), h: px(42), fontFace: MONO, fontSize: 12, align: "center", valign: "middle",
      shape: pres.shapes.ROUNDED_RECTANGLE, rectRadius: px(8), fill: { color: HEX.surface }, line: { color: HEX.line, width: 1.5 } });
  });
  s.addImage({ data: G.i_okcheck, x: px(620), y: px(840), w: px(40), h: px(40), altText: "" });
  T(s, [{ text: "Demo běží už teď", options: { bold: true, color: C.accent3 } }, { text: "  ·  somnoflow.reachout.cz", options: { color: C.text2 } }],
    { x: px(670), y: px(830), w: px(800), h: px(60), fontSize: 20, valign: "middle" });

  // čísla
  s = add("CF plocha", null, "20 minut na pacienta. 1 200 hodin ročně. Přístroj za 35 až 100 tisíc, který u 29,9 % pacientů ve 2. roce leží ve skříni.");
  [["20 min", "administrativy na pacienta", C.text1], ["1 200 h", "ročně", C.accent1], ["35–100 tis.", "Kč za přístroj", C.text1], ["29,9 %", "bez aktivity ve 2. roce", C.accent1]].forEach(([b, d, col], i) => {
    const x = 220 + (i % 2) * 760, y = 170 + Math.floor(i / 2) * 330;
    card(s, x, y, 720, 290);
    T(s, b, { x: px(x + 46), y: px(y + 40), w: px(640), h: px(130), fontSize: 60, bold: true, color: col });
    T(s, d, { x: px(x + 46), y: px(y + 175), w: px(640), h: px(50), fontSize: 17, color: C.text2 });
    if (i === 3) {
      s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: px(x + 46), y: px(y + 238), w: px(628), h: px(14), rectRadius: px(7), fill: { color: C.accent5 }, line: { color: C.accent5 } });
      s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: px(x + 46), y: px(y + 238), w: px(628 * 0.299), h: px(14), rectRadius: px(7), fill: { color: C.accent1 }, line: { color: C.accent1 } });
    }
  });
  src(s, "zdroj: konzultace FN Brno, 27. 11. 2026 · data VoZP (proxy přerušení terapie)");

  // pilot
  s = add("CF bílá", "Pilot", "Nejsme jen nápad. Aplikace je ready na pilot: běží, data ukládá ve FHIR a konektory jsou připravené. Chybí nám už jen to nejdůležitější, a to jsou data. Ta dnes leží v systémech nemocnic, tady AMIS, a u firem, které dodávají přístroje: cloud ResMed, cloud Löwenstein a Noxturnal. Proto potřebujeme přístupy do jejich databází a systémů. Dejte nám je a jdeme do pilotu.");
  pill(s, "ready na pilot", 90);
  center(s, [{ text: "Pilot? " }, { text: "Můžeme.", options: { color: C.accent1 } }], 130, 140, 66);
  ["aplikace běží", "data ve FHIR", "konektory připravené"].forEach((t, i) => {
    const x = 300 + i * 450;
    T(s, "✓  " + t, { x: px(x), y: px(290), w: px(420), h: px(60), fontSize: 16, bold: true, align: "center", valign: "middle", color: C.accent3,
      shape: pres.shapes.ROUNDED_RECTANGLE, rectRadius: px(10), fill: { color: HEX.okSoft }, line: { color: HEX.okSoft } });
  });
  center(s, [{ text: "Chybí jen to nejdůležitější: " }, { text: "data.", options: { color: C.accent1 } }], 370, 90, 32);
  lab(s, "nemocnice", 195, 480, 360);
  lab(s, "firmy s přístroji", 587, 480, 700);
  [["hospital", "AMIS", "nemocniční systém"], ["cloud", "AirView", "cloud ResMed"], ["cloud", "prismaCLOUD", "cloud Löwenstein"], ["pulse", "Noxturnal", "diagnostika Nox"]].forEach(([ic, b, d], i) => {
    const x = 195 + i * 392;
    card(s, x, 525, 360, 300);
    iconBox(s, ic, x + 36, 555, 56);
    T(s, b, { x: px(x + 36), y: px(625), w: px(310), h: px(60), fontSize: b.length > 10 ? 20 : 23, bold: true });
    T(s, d, { x: px(x + 36), y: px(685), w: px(300), h: px(44), fontSize: 14, color: C.text2 });
    T(s, "potřebujeme přístup", { x: px(x + 36), y: px(752), w: px(280), h: px(44), fontFace: MONO, fontSize: 11, align: "center", valign: "middle", color: C.accent4,
      shape: pres.shapes.ROUNDED_RECTANGLE, rectRadius: px(8), fill: { color: HEX.warnSoft }, line: { color: HEX.warnSoft } });
  });
  center(s, [{ text: "Potřebujeme " }, { text: "přístupy do databází a systémů", options: { color: C.accent1 } }, { text: " nemocnic i firem s přístroji." }], 860, 70, 22);

  // tým
  s = add("CF plocha", null, "(dodá člověk)");
  center(s, "Náš tým", 110, 140, 58);
  for (let i = 0; i < 4; i++) {
    const x = 270 + i * 360;
    card(s, x, 290, 300, 360, { fill: C.accent5, line: HEX.soft2, name: "fotka člena týmu" });
    T(s, "Jméno", { x: px(x), y: px(670), w: px(300), h: px(50), fontSize: 18, bold: true });
    T(s, "role", { x: px(x), y: px(720), w: px(300), h: px(40), fontFace: MONO, fontSize: 12, color: C.text2 });
  }
  todo(s, "fotky, jména a role dodá tým", 840);

  // změna
  s = add("CF modrá", "Závěr", "Je čas na změnu. … Mám to.");
  center(s, "Je čas na změnu.", 300, 220, 90, { color: C.background1 });
  center(s, "Mám to.", 520, 140, 58, { color: HEX.pale });
  ekg(s, 690, true);

  // závěr
  s = add("CF bílá", null, "Tohle byl ClinicFlow. Vyzkoušejte si ho, QR je na plátně.");
  ekg(s, 20);
  logo(s, 960, 350, 72);
  center(s, [{ text: "Jeden datový tok pro " }, { text: "spánkovou medicínu.", options: { color: C.accent1 } }], 420, 90, 32);
  card(s, 600, 540, 300, 300, { name: "QR demo" });
  s.addImage({ data: imgData(path.join(DECK, "media/qr-demo.png")), x: px(618), y: px(558), w: px(264), h: px(264), altText: "QR kód na demo somnoflow.reachout.cz/demo" });
  T(s, "somnoflow.reachout.cz/demo", { x: px(520), y: px(860), w: px(460), h: px(40), fontFace: MONO, fontSize: 13, color: C.text2, align: "center" });
  T(s, "QR na YouTube video doplníme", { x: px(1020), y: px(540), w: px(300), h: px(300), fontFace: MONO, fontSize: 13, color: C.accent4, align: "center", valign: "middle",
    shape: pres.shapes.ROUNDED_RECTANGLE, rectRadius: px(14), line: { color: HEX.warn, width: 2, dashType: "dash" }, objectName: "doplní tým" });
  T(s, "video na YouTube", { x: px(940), y: px(860), w: px(460), h: px(40), fontFace: MONO, fontSize: 13, color: C.text2, align: "center" });

  // noční pás: průběh prezentace v patě
  for (const { s: sl, n, white } of strips) {
    const lit = Math.round((n / total) * 30);
    sl.addImage({ data: await png(STRIP(lit, white ? "#FFFFFF" : "#1E4BB8", white ? "#4E6FC6" : "#D3DCEC"), 1184), x: px(410), y: px(1017), w: px(592), h: px(26), altText: "", objectName: "noční pás" });
  }

  await pres.writeFile({ fileName: OUT });
  const { applyTheme } = require(process.env.APPLY_THEME);
  await applyTheme(OUT, THEME);
  fs.writeFileSync(OUT + ".morph.json", JSON.stringify(morph));
  console.log("hotovo", OUT, "slidů", total, "morph", morph.join(","));
})();
