import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./test/browser",
  testMatch: "**/*.e2e.ts",
  forbidOnly: true,
  workers: 2,
  use: {
    baseURL: process.env.TRACKS_ORIGIN,
    viewport: { width: 1280, height: 800 },
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  webServer: {
    command: "vite build test/browser && vite preview test/browser --host 127.0.0.1 --port 0",
    env: { FORCE_COLOR: "0" },
    wait: { stdout: /Local:\s+(?<TRACKS_ORIGIN>http:\/\/127\.0\.0\.1:\d+)/ },
  },
});
