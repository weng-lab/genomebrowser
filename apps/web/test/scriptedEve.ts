import { spawn } from "node:child_process";
import { once } from "node:events";
import { cp, mkdtemp, rm, symlink } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

export async function freePort(host: string) {
  const server = createServer().listen(0, host);
  await once(server, "listening");
  const address = server.address();
  server.close();
  if (!address || typeof address === "string") throw new Error("No test port");
  return address.port;
}

/** Start the real Eve agent with only its model replaced. Both suites run from apps/web. */
export async function startScriptedEve(
  env: Record<string, string | undefined>,
  signal: AbortSignal,
) {
  const directory = await mkdtemp(resolve(tmpdir(), "genomebrowser-eve-test-"));
  let logs = "";
  let child: ReturnType<typeof spawn> | undefined;

  async function close() {
    if (child?.pid && child.exitCode === null && child.signalCode === null) {
      const exited = once(child, "exit");
      process.kill(-child.pid, "SIGTERM");
      await exited;
    }
    await rm(directory, { recursive: true, force: true });
  }

  try {
    await cp(resolve("agent"), resolve(directory, "agent"), { recursive: true });
    await cp(resolve("package.json"), resolve(directory, "package.json"));
    await cp(resolve("test/fixtures/eve-model.ts"), resolve(directory, "agent/agent.ts"));
    for (const name of ["node_modules", "features", "platform", "shared"]) {
      await symlink(resolve(name), resolve(directory, name), "dir");
    }

    const port = await freePort("127.0.0.1");
    const origin = `http://127.0.0.1:${port}`;
    const args = [
      resolve("node_modules/eve/bin/eve.js"),
      "dev",
      "--no-ui",
      "--no-default-extensions",
      "--host",
      "127.0.0.1",
      "--port",
      String(port),
    ];
    child = spawn(process.execPath, args, {
      cwd: directory,
      env: { ...process.env, ...env, NODE_ENV: "development", EVE_EVALUATION: "" },
      detached: true,
      stdio: "pipe",
    });
    const append = (data: Buffer) => {
      logs = (logs + data.toString()).slice(-10_000);
    };
    child.stdout?.on("data", append);
    child.stderr?.on("data", append);
    const deadline = Date.now() + 60_000;
    while (Date.now() < deadline && child.exitCode === null && child.signalCode === null) {
      signal.throwIfAborted();
      const response = await fetch(`${origin}/eve/v1/health`, {
        signal: AbortSignal.timeout(2000),
      }).catch(() => undefined);
      if (response?.ok) return { origin, close, logs: () => logs };
      await delay(200);
    }
    throw new Error(`Eve did not start at ${origin}\n${logs}`);
  } catch (error) {
    await close();
    throw error;
  }
}
