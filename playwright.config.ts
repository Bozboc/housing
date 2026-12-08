import { defineConfig } from "@playwright/test";

// Runs against the Supabase project in .env.local. Set BASE_URL to test a deployed site instead.
const base = process.env.BASE_URL ?? "http://localhost:3100";
export default defineConfig({
  testDir: "./e2e",
  timeout: 90_000,
  expect: { timeout: 15_000 },
  workers: 1,
  globalTeardown: "./e2e/teardown.ts",
  fullyParallel: false,
  reporter: [["list"], ["html", { open: "never" }]],
  use: { baseURL: base, trace: "retain-on-failure", screenshot: "only-on-failure", viewport: { width: 1280, height: 800 } },
  webServer: process.env.BASE_URL ? undefined : {
    command: "npm run build && npm run start -- -p 3100",
    url: base,
    reuseExistingServer: false,
    timeout: 400_000,
  },
});
