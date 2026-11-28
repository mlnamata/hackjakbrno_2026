import { expect, test } from "@playwright/test";
import { createRequire } from "node:module";
import { newPageAs } from "./helpers";

// Přístupnost (issue #42): axe-core, WCAG 2.1 A a AA, hlavní stránky personálu i pacienta, světlý i tmavý režim.
const AXE = createRequire(__filename).resolve("axe-core/axe.min.js");
const PAGES = ["/", "/pacienti", "/pacienti/S011", "/pacienti/S081", "/pacienti/S011/dokument", "/pacienti/S011/kontrola", "/kalendar", "/pomucky", "/uzivatele", "/kiosk", "/import", "/integrace", "/nastaveni", "/dotaznik", "/aplikace/demo-S011", "/prihlaseni"];

for (const theme of ["light", "dark"] as const) {
  test(`bez porušení WCAG 2.1 AA (${theme === "light" ? "světlý" : "tmavý"} režim)`, async ({ browser }) => {
    test.setTimeout(120_000);
    const page = await newPageAs(await browser.newContext(), "admin"); // správce vidí všechny stránky (i Uživatelé)
    await page.evaluate((t) => localStorage.setItem("sf-theme", t), theme);
    const found: string[] = [];
    for (const path of PAGES) {
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      await page.addScriptTag({ path: AXE });
      const violations = await page.evaluate(async () => {
        // @ts-expect-error axe je vložený skriptem výše
        const r = await window.axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] });
        return r.violations.map((v: { id: string; impact: string; nodes: unknown[] }) => `${v.id} (${v.impact}, ${v.nodes.length}×)`);
      });
      found.push(...violations.map((v: string) => `${path}: ${v}`));
    }
    expect(found).toEqual([]);
  });
}
