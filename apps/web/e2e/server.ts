// Playwright Test and verify-web start this process from apps/web. The parent
// signals the whole process group at teardown, including on test failure.
import { spawn, type ChildProcess } from "node:child_process";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import { freePort, startScriptedEve, stopServer } from "../test/scriptedEve.ts";
import { postgresUrl, redisUrl } from "./services.mts";

const port = process.argv[2] ?? String(await freePort("localhost"));
const origin = `http://localhost:${port}`;
const env = {
  NODE_ENV: "development",
  REDIS_URL: redisUrl,
  VERCEL_DEPLOYMENT_ID: "",
  VERCEL_ENV: "",
  VERCEL_URL: "",
  VERCEL: "",
  GB_AGENT_NAMESPACE: process.env.GB_E2E_NAMESPACE ?? `e2e-${crypto.randomUUID()}`,
  GB_AGENT_APP_ORIGIN: origin,
} as const;

const lifetime = new AbortController();
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => lifetime.abort());

process.env.GB_TEST_DATABASE_URL = postgresUrl;
const { createTestDatabase } = await import("../test/sessionFixtures.ts");
const database = await createTestDatabase();
let eve: Awaited<ReturnType<typeof startScriptedEve>> | undefined;
let next: ChildProcess | undefined;
try {
  eve = await startScriptedEve(env, lifetime.signal);
  lifetime.signal.throwIfAborted();
  next = spawn(
    process.execPath,
    ["node_modules/next/dist/bin/next", "dev", "--hostname", "localhost", "--port", port],
    {
      stdio: "inherit",
      env: {
        ...process.env,
        ...env,
        NEXT_TELEMETRY_DISABLED: "1",
        NEXT_PUBLIC_CLERK_PREFETCH_UI: "false",
        DATABASE_URL: database.url,
        INSTANCE_CONNECTION_NAME: "",
        EVE_BASE_URL: eve.origin,
        SCREEN_API_KEY: "offline",
        NODE_OPTIONS: `--import=${new URL("./screen.mjs", import.meta.url).href}`,
      },
    },
  );
  // Stop the whole workspace when either server exits, including during startup.
  const stopped = Promise.race([
    once(lifetime.signal, "abort").then(() => 0),
    once(next, "exit").then(([code]) => code ?? 1),
    eve.exited.then(() => 1),
  ]).finally(() => lifetime.abort());
  while (!lifetime.signal.aborted) {
    const response = await fetch(`${origin}/browser`, {
      redirect: "manual",
      signal: lifetime.signal,
    }).catch(() => undefined);
    if (response) {
      await response.body?.cancel();
      if (!response.ok) throw new Error(`GET /browser returned ${response.status}`);
      console.log(`Workspace ready at ${origin}`);
      break;
    }
    await delay(200);
  }
  process.exitCode = await stopped;
} finally {
  await Promise.all([stopServer(next), eve?.close(), database.drop()]);
}
