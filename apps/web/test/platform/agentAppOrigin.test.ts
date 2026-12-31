import { expect, it } from "vitest";
import { agentAppOrigin } from "../../platform/server/deployment";

const production: NodeJS.ProcessEnv = {
  NODE_ENV: "production",
  VERCEL_ENV: "production",
  VERCEL_PROJECT_PRODUCTION_URL: "browser.example.test",
  VERCEL_URL: "deployment.example.test",
};

it("uses the project domain for production callbacks unless explicitly overridden", () => {
  expect(agentAppOrigin(production)).toBe("https://browser.example.test");
  expect(agentAppOrigin({ ...production, GB_AGENT_APP_ORIGIN: " https://app.example.test " })).toBe(
    "https://app.example.test",
  );
});

it("keeps preview callbacks on their own deployment", () => {
  expect(agentAppOrigin({ ...production, VERCEL_ENV: "preview" })).toBe(
    "https://deployment.example.test",
  );
});

it("falls back to the deployment URL or localhost without a project domain", () => {
  expect(agentAppOrigin({ ...production, VERCEL_PROJECT_PRODUCTION_URL: undefined })).toBe(
    "https://deployment.example.test",
  );
  expect(agentAppOrigin({ NODE_ENV: "development" })).toBe("http://localhost:3000");
});
