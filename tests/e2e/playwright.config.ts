import { defineConfig, devices } from "@playwright/test";

// Spouští se proti BĚŽÍCÍMU webu (lokálně http://localhost:3000, produkce přes E2E_BASE_URL). Nic nespouští samo.
// Proměnné: E2E_BASE_URL, E2E_DOCTOR_PASSWORD, E2E_NURSE_PASSWORD, E2E_DEMO=1 (zapnutý DEMO_MODE), E2E_EXPECT_FHIR=1.
export default defineConfig({
  testDir: "./specs",
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [["list"]],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3000",
    trace: "off",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 900 } } },
  ],
});
