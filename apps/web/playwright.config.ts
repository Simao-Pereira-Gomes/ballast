import { defineConfig, devices } from "@playwright/test"

export const smokePort = 3200

export default defineConfig({
  testDir: "e2e",
  globalSetup: "./e2e/global-setup.ts",
  timeout: 30_000,
  use: { baseURL: `http://127.0.0.1:${smokePort}` },
  // The specs share one database, and the smoke story starts from an empty one,
  // so it runs on its own before the others.
  projects: [
    { name: "smoke", testMatch: "smoke.spec.ts", use: { ...devices["Desktop Chrome"] } },
    {
      name: "chromium",
      testIgnore: "smoke.spec.ts",
      dependencies: ["smoke"],
      use: { ...devices["Desktop Chrome"] },
    },
  ],
})
