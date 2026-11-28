import { expect, type BrowserContext, type Page } from "@playwright/test";
import path from "node:path";

export const DOCTOR_PW = process.env.E2E_DOCTOR_PASSWORD ?? "x";
export const NURSE_PW = process.env.E2E_NURSE_PASSWORD ?? "x";
export const ADMIN_PW = process.env.E2E_ADMIN_PASSWORD ?? "x";
export const DEMO_ON = process.env.E2E_DEMO === "1";
export const VZORY = path.resolve(__dirname, "../../../data/vzory");

/** Přihlášení přes přihlašovací stránku (funguje i při vypnutém přihlášení, kdy server vezme cokoli). */
export const DOCTOR_USER = process.env.E2E_DOCTOR_USER ?? "lekar";
export const NURSE_USER = process.env.E2E_NURSE_USER ?? "sestra";

/** Přihlášení jménem a heslem, role se určí podle účtu (funguje i při vypnutém přihlášení, kdy server vezme cokoli). */
export async function login(page: Page, role: "admin" | "doctor" | "nurse" | "demo"): Promise<void> {
  await page.goto("/prihlaseni");
  if (role === "demo") { // porota: vstup z /demo (tlačítko na přihlašovací stránce už není)
    await page.request.post("/api/auth/demo");
    await page.goto("/");
  } else {
    await page.waitForLoadState("networkidle"); // vyplnit až po hydrataci
    await page.getByLabel("Přihlašovací jméno").fill(role === "admin" ? "admin" : role === "nurse" ? NURSE_USER : DOCTOR_USER);
    await page.getByLabel("Heslo").fill(role === "admin" ? ADMIN_PW : role === "nurse" ? NURSE_PW : DOCTOR_PW);
    await page.getByRole("button", { name: "Přihlásit", exact: true }).click();
  }
  await page.waitForURL((u) => !u.pathname.startsWith("/prihlaseni"));
}

export async function newPageAs(context: BrowserContext, role: "admin" | "doctor" | "nurse" | "demo"): Promise<Page> {
  const page = await context.newPage();
  await login(page, role);
  await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
  return page;
}

/** Vyplní dotazník ESS na tabletu/telefonu: všech 8 otázek odpovědí `answer` a výška s váhou. */
export async function fillEss(page: Page, answer = 1, height = "172", weight = "84"): Promise<void> {
  await page.getByRole("button", { name: "Začít" }).click();
  for (let i = 0; i < 8; i++) {
    await page.getByRole("button", { name: /^\d/ }).nth(answer).click();
    await page.waitForTimeout(450);
  }
  await page.getByLabel("Výška (cm)").fill(height);
  await page.getByLabel("Váha (kg)").fill(weight);
  await page.getByRole("button", { name: /Dál/ }).click();
  await page.getByRole("button", { name: "Odeslat" }).click();
}

/** Stránka Dotazník: otevře pop-up výběru pacienta, najde ho (ID nebo RČ) a klikne na akci u jeho řádku. */
export async function kioskPick(page: Page, query: string, action: "Předat tablet" | "Otevřít zde" | "QR pro telefon"): Promise<void> {
  await page.goto("/kiosk");
  await page.waitForLoadState("networkidle"); // klikat až po hydrataci
  await page.getByTestId("kiosk-pick").click();
  await page.getByTestId("ps-quick").fill(query);
  await page.keyboard.press("Enter");
  const row = page.getByTestId("ps-results").locator("tr").filter({ hasText: query });
  await row.getByRole("button", { name: action }).click();
}
