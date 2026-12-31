import { expect, it } from "vitest";
import { agentRedisNamespace, sessionRedisNamespace } from "../../platform/server/deployment";

const preview: NodeJS.ProcessEnv = {
  NODE_ENV: "production",
  VERCEL_ENV: "preview",
  VERCEL_PROJECT_ID: "prj_browser",
  VERCEL_DEPLOYMENT_ID: "dpl_first",
  VERCEL_URL: "first.vercel.app",
  VERCEL_GIT_COMMIT_REF: "first",
  INSTANCE_CONNECTION_NAME: "project:region:instance",
  DB_NAME: "sessions",
};

it.each(["production", "preview"])(
  "shares session events but isolates commands across %s deployments of the same database",
  (environment) => {
    const first = { ...preview, VERCEL_ENV: environment };
    const second = {
      ...first,
      VERCEL_DEPLOYMENT_ID: "dpl_second",
      VERCEL_URL: "second.vercel.app",
      VERCEL_GIT_COMMIT_REF: "second",
      // Cloud SQL takes precedence over a URL left in the environment.
      DATABASE_URL: "postgres://localhost/unused",
    };

    expect(sessionRedisNamespace(first)).toBe(sessionRedisNamespace(second));
    expect(agentRedisNamespace(first)).not.toBe(agentRedisNamespace(second));
  },
);

it.each([
  ["VERCEL_ENV", "production"],
  ["VERCEL_TARGET_ENV", "staging"],
  ["VERCEL_PROJECT_ID", "prj_fork"],
  ["INSTANCE_CONNECTION_NAME", "project:region:clone"],
  ["DB_NAME", "branch_copy"],
])("isolates session channels when %s differs", (key, value) => {
  expect(sessionRedisNamespace({ ...preview, [key]: value })).not.toBe(
    sessionRedisNamespace(preview),
  );
});

it("separates direct PostgreSQL connections without publishing the connection string", () => {
  const direct = {
    ...preview,
    INSTANCE_CONNECTION_NAME: "",
    DATABASE_URL: "postgres://user:private@db.example.test/sessions",
  };
  const key = sessionRedisNamespace(direct);
  expect(key).toBe(sessionRedisNamespace({ ...direct, VERCEL_DEPLOYMENT_ID: "dpl_second" }));
  expect(key).not.toBe(
    sessionRedisNamespace({ ...direct, DATABASE_URL: direct.DATABASE_URL + "_copy" }),
  );
  expect(key).not.toContain("private");
});

it.each<NodeJS.ProcessEnv>([
  { NODE_ENV: "test", VERCEL_DEPLOYMENT_ID: "test-42" },
  { NODE_ENV: "development", VERCEL_ENV: "development", VERCEL_DEPLOYMENT_ID: "verify-1" },
  { NODE_ENV: "development", VERCEL_URL: "local.example.test" },
  { NODE_ENV: "test", GB_AGENT_NAMESPACE: "run-a" },
  { ...preview, NODE_ENV: "test", VERCEL_DEPLOYMENT_ID: "test-43" },
  { ...preview, VERCEL_ENV: undefined },
  { ...preview, VERCEL_PROJECT_ID: undefined },
  { ...preview, DB_NAME: undefined },
  { ...preview, INSTANCE_CONNECTION_NAME: undefined },
])("keeps the local or deployment namespace when sharing is unsafe (%#)", (env) => {
  expect(sessionRedisNamespace(env)).toBe(agentRedisNamespace(env));
});
