import { defineConfig } from "@playwright/test";
import { testClerk } from "./test/testClerk.mts";

// The runner and each worker load this config. Keep one signing key for the run.
const clerk = testClerk(process.env.GB_E2E_SIGNING_KEY);
process.env.GB_E2E_SIGNING_KEY = clerk.privateKey
  .export({ type: "pkcs8", format: "pem" })
  .toString();

export default defineConfig({
  testDir: "./e2e",
  testMatch: "**/*.spec.mts",
  forbidOnly: true,
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 20_000 },
  use: {
    actionTimeout: 30_000,
    viewport: { width: 1440, height: 900 },
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  webServer: {
    command: "node e2e/server.ts",
    env: { ...clerk.env, GB_E2E_SIGNING_KEY: "", FORCE_COLOR: "0" },
    wait: { stdout: new RegExp("Workspace ready at (?<GB_E2E_ORIGIN>http://localhost:[0-9]+)") },
    timeout: 120_000,
    gracefulShutdown: { signal: "SIGTERM", timeout: 10_000 },
  },
});
