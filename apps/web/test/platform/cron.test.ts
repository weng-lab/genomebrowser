import { afterEach, expect, it, vi } from "vitest";
import { isCronRequest } from "../../platform/server/cron";
import vercel from "../../vercel.json";

const purge = await import("../../app/api/cron/purge-collections/route");

const call = (authorization?: string) =>
  new Request("http://localhost/api/cron/purge-collections", {
    headers: authorization ? { authorization } : {},
  });

afterEach(() => {
  vi.unstubAllEnvs();
});

it("schedules the GET-only cleanup once a day without a duplicate cron job", () => {
  const path = "/api/cron/purge-collections";
  expect(vercel).toMatchObject({
    schedules: { "purge-collections": { path, requestMethod: "GET", schedule: "0 9 * * *" } },
  });
  expect(vercel).not.toHaveProperty(
    "crons",
    expect.arrayContaining([expect.objectContaining({ path })]),
  );
});

it("lets only requests bearing the deployment's cron secret run scheduled jobs", () => {
  const env = { CRON_SECRET: "a-long-random-cron-secret" };
  expect(isCronRequest(call("Bearer a-long-random-cron-secret"), env)).toBe(true);
  for (const authorization of [undefined, "Bearer wrong", "a-long-random-cron-secret", "Bearer "])
    expect(isCronRequest(call(authorization), env)).toBe(false);
  // Without a secret configured, nothing passes, whatever it sends.
  for (const env of [{}, { CRON_SECRET: " " }])
    for (const authorization of [undefined, "Bearer", "Bearer undefined"])
      expect(isCronRequest(call(authorization), env)).toBe(false);
});

it("refuses to purge Recently deleted for anyone but the scheduler", async () => {
  vi.stubEnv("CRON_SECRET", "a-long-random-cron-secret");
  for (const authorization of [undefined, "Bearer wrong"])
    expect((await purge.GET(call(authorization))).status).toBe(401);
});
