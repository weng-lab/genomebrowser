import { expect, it } from "vitest";
import { agentRedisNamespace, sessionRedisNamespace } from "../../platform/server/deployment";

it.each(["production", "preview"])(
  "shares session events but isolates commands across %s deployments",
  (environment) => {
    const first: NodeJS.ProcessEnv = {
      NODE_ENV: "production",
      VERCEL_ENV: environment,
      VERCEL_DEPLOYMENT_ID: "dpl_first",
      VERCEL_URL: "first.vercel.app",
      VERCEL_GIT_COMMIT_REF: "first",
    };
    const second = {
      ...first,
      VERCEL_DEPLOYMENT_ID: "dpl_second",
      VERCEL_URL: "second.vercel.app",
      VERCEL_GIT_COMMIT_REF: "second",
    };

    expect(sessionRedisNamespace(first)).toBe(sessionRedisNamespace(second));
    expect(agentRedisNamespace(first)).not.toBe(agentRedisNamespace(second));
  },
);

it("keeps preview session events out of production", () => {
  expect(sessionRedisNamespace({ NODE_ENV: "production", VERCEL_ENV: "preview" })).not.toBe(
    sessionRedisNamespace({ NODE_ENV: "production", VERCEL_ENV: "production" }),
  );
});

it("preserves local Redis isolation for test runs", () => {
  expect(sessionRedisNamespace({ NODE_ENV: "test", GB_AGENT_NAMESPACE: "run-a" })).not.toBe(
    sessionRedisNamespace({ NODE_ENV: "test", GB_AGENT_NAMESPACE: "run-b" }),
  );
});
