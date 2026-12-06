import { defineConfig, devices } from "@playwright/test";

// Gercek filo backend'ine (bellek modu, ROS koprusu yok) karsi uctan uca testler.
// Once `npm run build` (dist/) gerekir; backend dist/'i ayni portta sunar.
// Backend ana repodaki fleet/ klasorudur: FLEET_DIR ile yolu verin (varsayilan: yan klasorde ana repo)
// ya da calisan bir backend icin E2E_BASE_URL kullanin.
const FLEET_DIR = process.env.FLEET_DIR ?? "../yektemak-autonomous-pallet-robot-/fleet";
const PORT = Number(process.env.E2E_PORT ?? 18091);
const BASE_URL = process.env.E2E_BASE_URL ?? `http://127.0.0.1:${PORT}`;

export default defineConfig({
  testDir: "e2e",
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: BASE_URL,
    trace: "off",
    locale: "tr-TR",
    // Onceden kurulu bir Chromium kullanmak icin (CI'da `npx playwright install` yeterli)
    launchOptions: process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : {},
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"], viewport: { width: 1400, height: 900 } } }],
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : {
        command: `uv run --project ${FLEET_DIR} --frozen movera-fleet --config e2e/fixtures/fleet.yaml --port ${PORT} --log-level warning`,
        url: `${BASE_URL}/api/v2/healthz`,
        reuseExistingServer: !process.env.CI,
        timeout: 120_000,
        stdout: "ignore",
        stderr: "pipe",
      },
});
