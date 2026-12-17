import { defineConfig, devices } from "@playwright/test";

// Runs against a live installation: docker compose up -d --build, then npx playwright test.
// BASE_URL selects another one, for example the public demo.
const base = process.env.BASE_URL ?? "http://localhost:8080";

// The global setup signs in once and exposes the token, so API calls made by the tests carry it as well.
const token = process.env.RUSHDESK_TOKEN;

export default defineConfig({
  testDir: "e2e",
  globalSetup: "./e2e/global-setup.ts",
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [["list"]],
  use: {
    baseURL: `${base}/rushdesk/`, trace: "retain-on-failure", screenshot: "only-on-failure",
    storageState: "e2e/.auth/manager.json", ...(token ? { extraHTTPHeaders: { Authorization: `Bearer ${token}` } } : {}),
  },
  projects: [
    { name: "desktop", testIgnore: /mobile\.spec\.ts/, use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } },
    { name: "mobile", testMatch: /mobile\.spec\.ts/, use: { ...devices["Pixel 7"] } },
  ],
});
