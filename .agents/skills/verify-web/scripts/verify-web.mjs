#!/usr/bin/env node
/**
 * Harness for driving and verifying @weng-lab/web (and its Storybook)
 * with isolated Playwright CLI sessions, local or live Clerk, health checks,
 * evidence capture, deterministic screencast replay, and safe teardown.
 */
import { execFile, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import {
  closeSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import http from "node:http";
import net from "node:net";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

import { sessionCookies, testClerk } from "../../../../apps/web/test/testClerk.mts";
import { postgresUrl, redisUrl as testRedisUrl } from "../../../../apps/web/e2e/services.mts";

import { launchWorktree, removeWorktree } from "./worktree.mjs";

const execFileAsync = promisify(execFile);

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(SCRIPT_DIR, "../../../..");
const WEB_DIR = join(REPO_ROOT, "apps/web");
const ENV_LOCAL_PATH = join(WEB_DIR, ".env.local");
const NEXT_DEV_LOCK = join(WEB_DIR, ".next/dev/lock");
const PLAYWRIGHT_BIN = join(REPO_ROOT, "node_modules/.bin/playwright");
const LATEST_POINTER = "/tmp/gb-verify-latest.txt";
const EVIDENCE_ROOT = "/tmp/gb-verify-evidence";
const DEFAULT_VERIFY_EMAIL = "verify-web+clerk_test@example.com";
const DEFAULT_PORT = 3099;
const DEFAULT_DESIGN_PORT = 6009;
const DEFAULT_REDIS_URL = "redis://127.0.0.1:6379";
const DEFAULT_STEP_TIMEOUT_MS = 30_000;
const VISIBLE_TYPING_MAX_CHARS = 22;
const VISIBLE_TYPING_DELAY_MS = 45;

function usage() {
  console.log(`Usage: verify-web.mjs <command> [options]

Commands:
  launch [--worktree] [--port <n>] [--run-id <id>] [--signed-out] [--design | --live [--skip-migrate]] [--viewport <WxH>]
      Start an isolated @weng-lab/web (or Storybook) instance and open a matching Playwright CLI session.
  doctor [--run-id <id>]
      Read-only health check: server process, HTTP readiness, Postgres/Redis, browser session, auth, and git HEAD.
  browser [--run-id <id>] [--] <command args...>
      Run a Playwright CLI command (or verify-web locator/wait command) against this run's isolated session.
  screenshot [--run-id <id>] <name> [--full]
      Save a PNG screenshot under the run's evidence directory and print its path.
  snapshot [--run-id <id>] <name>
      Save a YAML ARIA snapshot (.aria.txt) under the run's evidence directory and print its path.
  record [--run-id <id>] start <name> [--fps <n>] [--cursor | --no-cursor] [--contact-sheet] [--format mp4|webm]
         [--run-id <id>] restart <name> [--fps <n>] [--cursor | --no-cursor] [--contact-sheet] [--format mp4|webm]
         [--run-id <id>] stop
      Record a video (.mp4 by default, or .webm) under the run's evidence directory.
  replay [--run-id <id>] <script.json | -> [--record <name>] [--pace <ms>] [--end-pause <ms>] [--fps <n>] [--no-cursor] [--no-contact-sheet] [--format mp4|webm]
      Deterministically run a JSON list of commands in one Playwright run-code call (fast dry run by default, or 30 fps screencast recording with --record).
  mcp-token [--run-id <id>]
      Print a short-lived Clerk Bearer token for calling /api/mcp as the signed-in verification user.
  cleanup [--run-id <id>] [--all-verify-sessions]
      Delete sessions created during this run, close the browser session, stop the server, and keep evidence intact.
  evidence [--run-id <id>]
      Print the evidence directory and list captured artifacts.
`);
}

function fail(message) {
  console.error(`verify-web: ${message}`);
  process.exit(1);
}

function parseDotEnv(filePath) {
  if (!existsSync(filePath)) return {};
  const result = {};
  const content = readFileSync(filePath, "utf8");
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (key) result[key] = value;
  }
  return result;
}

function loadWebEnv() {
  const fileEnv = parseDotEnv(ENV_LOCAL_PATH);
  return { ...fileEnv, ...process.env };
}

function stateDirFor(runId) {
  if (!/^[a-zA-Z0-9_-][a-zA-Z0-9._-]*$/.test(runId)) fail("Invalid verification run ID.");
  return `/tmp/gb-verify-${runId}`;
}

function statePathFor(runId) {
  return join(stateDirFor(runId), "state.json");
}

function resolveRunId(explicitRunId) {
  if (explicitRunId) return explicitRunId;
  if (process.env.GB_VERIFY_RUN_ID) return process.env.GB_VERIFY_RUN_ID;
  if (existsSync(LATEST_POINTER)) {
    const id = readFileSync(LATEST_POINTER, "utf8").trim();
    if (id) return id;
  }
  fail("No active verification run found. Run `launch` first or pass `--run-id <id>`.");
}

function loadState(explicitRunId) {
  const runId = resolveRunId(explicitRunId);
  const path = statePathFor(runId);
  if (!existsSync(path)) {
    fail(`Run state not found at ${path}. Run \`launch\` first.`);
  }
  const state = JSON.parse(readFileSync(path, "utf8"));
  if (state.runId !== runId) fail("Verification run ID does not match its saved state.");
  return state;
}

function saveState(state) {
  mkdirSync(stateDirFor(state.runId), { recursive: true });
  writeFileSync(statePathFor(state.runId), `${JSON.stringify(state, null, 2)}\n`, "utf8");
  writeFileSync(LATEST_POINTER, `${state.runId}\n`, "utf8");
}

function extractOption(args, flag) {
  const idx = args.indexOf(flag);
  if (idx === -1) return undefined;
  const value = args[idx + 1];
  if (value === undefined || value.startsWith("--")) fail(`Missing value for ${flag}`);
  args.splice(idx, 2);
  return value;
}

function extractFlag(args, flag) {
  const idx = args.indexOf(flag);
  if (idx === -1) return false;
  args.splice(idx, 1);
  return true;
}

function isPidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function isTcpOpen(host, port, timeoutMs = 1500) {
  return new Promise((resolveOpen) => {
    const socket = net.createConnection({ host, port });
    let settled = false;
    const finish = (open) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolveOpen(open);
    };
    socket.setTimeout(timeoutMs, () => finish(false));
    socket.once("connect", () => finish(true));
    socket.once("error", () => finish(false));
  });
}

function checkRedisPing(redisUrl, timeoutMs = 1500) {
  return new Promise((resolvePing) => {
    let parsed;
    try {
      parsed = new URL(redisUrl);
    } catch {
      resolvePing(false);
      return;
    }
    const host = parsed.hostname || "127.0.0.1";
    const port = Number(parsed.port || 6379);
    const socket = net.createConnection({ host, port });
    let settled = false;
    let buf = "";
    const finish = (ok) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolvePing(ok);
    };
    socket.setTimeout(timeoutMs, () => finish(false));
    socket.once("connect", () => {
      socket.write("PING\r\n");
    });
    socket.on("data", (chunk) => {
      buf += chunk.toString("utf8");
      if (buf.includes("+PONG")) finish(true);
    });
    socket.once("error", () => finish(false));
  });
}

async function getGitHead() {
  try {
    const { stdout } = await execFileAsync("git", ["rev-parse", "--short", "HEAD"], {
      cwd: REPO_ROOT,
    });
    return stdout.trim();
  } catch {
    return "unknown";
  }
}

function redactSecrets(text) {
  return String(text).replace(/(__clerk_ticket=)[^&\s"']+/g, "$1<redacted>");
}

function browserEnv() {
  const env = { ...process.env };
  // Chromium's SingletonSocket fails when TMPDIR / XDG_RUNTIME_DIR exceeds Unix socket limits (~108 bytes).
  if ((env.TMPDIR?.length ?? 0) > 40) env.TMPDIR = "/tmp";
  if ((env.XDG_RUNTIME_DIR?.length ?? 0) > 40) env.XDG_RUNTIME_DIR = "/tmp";
  return env;
}

const PLAYWRIGHT_INSTALL_HINT = [
  "Install Playwright and download Chromium from the repository root:",
  "  pnpm install",
  "  pnpm exec playwright install chromium",
  "For video recording, ffmpeg is also required (brew install ffmpeg or sudo apt install ffmpeg).",
].join("\n");

const FFMPEG_INSTALL_HINT = [
  "ffmpeg is required on PATH for video recording:",
  "  brew install ffmpeg            # macOS",
  "  sudo apt install ffmpeg        # Debian / Ubuntu",
].join("\n");

async function isBinaryAvailable(cmd, versionArgs = ["--version"]) {
  try {
    await execFileAsync(cmd, versionArgs, { cwd: REPO_ROOT, timeout: 5000 });
    return true;
  } catch (error) {
    return error?.code !== "ENOENT";
  }
}

function playwrightCommand() {
  return existsSync(PLAYWRIGHT_BIN) ? PLAYWRIGHT_BIN : "playwright";
}

async function requirePlaywright() {
  const bin = playwrightCommand();
  if (!(await isBinaryAvailable(bin, ["--version"]))) {
    fail(`Playwright CLI is not installed.\n${PLAYWRIGHT_INSTALL_HINT}`);
  }
  try {
    const { chromium } = await import("@playwright/test");
    const execPath = chromium.executablePath();
    if (!execPath || !existsSync(execPath)) {
      fail(
        `Playwright Chromium is not installed (expected at ${execPath || "ms-playwright cache"}).\n${PLAYWRIGHT_INSTALL_HINT}`,
      );
    }
  } catch (error) {
    fail(
      `Could not load @playwright/test (${error?.message || String(error)}).\n${PLAYWRIGHT_INSTALL_HINT}`,
    );
  }
}

async function requireFfmpeg() {
  if (!(await isBinaryAvailable("ffmpeg", ["-version"]))) {
    fail(`ffmpeg is not installed or not on PATH.\n${FFMPEG_INSTALL_HINT}`);
  }
}

async function runPlaywrightCli(
  session,
  stateDir,
  args,
  { raw = false, allowFail = false, timeout = 120_000, signal } = {},
) {
  mkdirSync(stateDir, { recursive: true });
  const fullArgs = ["cli", `-s=${session}`, ...(raw ? ["--raw"] : []), ...args];
  try {
    const { stdout, stderr } = await execFileAsync(playwrightCommand(), fullArgs, {
      cwd: stateDir,
      env: browserEnv(),
      maxBuffer: 16 * 1024 * 1024,
      timeout,
      signal,
    });
    return { ok: true, stdout, stderr };
  } catch (error) {
    if (allowFail) {
      return { ok: false, error, stdout: error?.stdout ?? "", stderr: error?.stderr ?? "" };
    }
    const detail = error?.stderr || error?.stdout || error?.message || String(error);
    throw new Error(
      `playwright cli ${redactSecrets(args.join(" "))} failed: ${redactSecrets(detail.trim())}`,
      { cause: error },
    );
  }
}

async function runCode(session, stateDir, fnSource, { timeout = 120_000, signal } = {}) {
  const scriptPath = join(stateDir, `run-code-${randomBytes(4).toString("hex")}.js`);
  writeFileSync(scriptPath, fnSource, "utf8");
  try {
    const { stdout } = await runPlaywrightCli(
      session,
      stateDir,
      ["run-code", `--filename=${scriptPath}`],
      { raw: true, timeout, signal },
    );
    const trimmed = stdout.trim();
    if (!trimmed) return undefined;
    try {
      return JSON.parse(trimmed);
    } catch {
      return trimmed;
    }
  } finally {
    rmSync(scriptPath, { force: true });
  }
}

async function browserEval(session, stateDir, expression) {
  return runCode(
    session,
    stateDir,
    `async (page) => await page.evaluate(${JSON.stringify(`(${expression})`)})`,
  );
}

async function clerkRequest(secretKey, path, { method = "GET", body } = {}) {
  const options = {
    method,
    headers: {
      Authorization: `Bearer ${secretKey}`,
      "Content-Type": "application/json",
    },
  };
  if (body !== undefined) {
    options.body = JSON.stringify(body);
  }
  const res = await fetch(`https://api.clerk.com/v1${path}`, options);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg =
      data?.errors?.[0]?.long_message || data?.errors?.[0]?.message || `HTTP ${res.status}`;
    throw new Error(`Clerk API ${method} ${path} failed: ${msg}`);
  }
  return data;
}

async function ensureVerifyClerkUser(env) {
  const secretKey = env.CLERK_SECRET_KEY;
  if (env.GB_VERIFY_CLERK_USER_ID) {
    const user = await clerkRequest(
      secretKey,
      `/users/${encodeURIComponent(env.GB_VERIFY_CLERK_USER_ID)}`,
    );
    const email = user.email_addresses?.[0]?.email_address ?? "custom-user";
    return { id: user.id, email };
  }
  const email = env.GB_VERIFY_CLERK_EMAIL || DEFAULT_VERIFY_EMAIL;
  const existing = await clerkRequest(
    secretKey,
    `/users?email_address=${encodeURIComponent(email)}`,
  );
  if (Array.isArray(existing) && existing.length > 0) {
    return { id: existing[0].id, email };
  }
  const created = await clerkRequest(secretKey, "/users", {
    method: "POST",
    body: {
      email_address: [email],
      first_name: "Verify",
      last_name: "Bot",
      skip_password_requirement: true,
      skip_password_checks: true,
    },
  });
  return { id: created.id, email };
}

async function waitForHttpReady(url, pid, logPath, timeoutMs = 90_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (!isPidAlive(pid)) {
      const logTail = existsSync(logPath)
        ? readFileSync(logPath, "utf8").split(/\r?\n/).slice(-30).join("\n")
        : "";
      throw new Error(`Server process (${pid}) exited before becoming ready.\n${logTail}`);
    }
    try {
      const res = await fetch(url, { redirect: "manual" });
      if (res.status >= 200 && res.status < 400) {
        return res.status;
      }
    } catch {
      // Server still starting.
    }
    await new Promise((resolveWait) => {
      setTimeout(resolveWait, 500);
    });
  }
  const logTail = existsSync(logPath)
    ? readFileSync(logPath, "utf8").split(/\r?\n/).slice(-30).join("\n")
    : "";
  throw new Error(`Timed out waiting for ${url} after ${timeoutMs}ms.\n${logTail}`);
}

async function killProcessGroup(pid) {
  if (!isPidAlive(pid)) return;
  try {
    process.kill(-pid, "SIGTERM");
  } catch {
    try {
      process.kill(pid, "SIGTERM");
    } catch {
      return;
    }
  }
  const deadline = Date.now() + 5000;
  while (Date.now() < deadline && isPidAlive(pid)) {
    await new Promise((resolveWait) => {
      setTimeout(resolveWait, 150);
    });
  }
  if (isPidAlive(pid)) {
    try {
      process.kill(-pid, "SIGKILL");
    } catch {
      try {
        process.kill(pid, "SIGKILL");
      } catch {
        // Already exited.
      }
    }
  }
}

async function listSessionsInBrowser(session, stateDir) {
  const result = await browserEval(
    session,
    stateDir,
    `(async () => {
      const res = await fetch("/api/sessions", { credentials: "same-origin" });
      if (!res.ok) return { ok: false, status: res.status, sessions: [] };
      const data = await res.json();
      const list = Array.isArray(data) ? data : (data.sessions ?? []);
      return { ok: true, status: res.status, sessions: list.map((s) => ({ id: s.id, name: s.name })) };
    })()`,
  );
  return result ?? { ok: false, status: 0, sessions: [] };
}

function parseViewport(viewportStr) {
  const match = /^(\d+)x(\d+)$/.exec(viewportStr);
  if (!match) fail(`Invalid --viewport "${viewportStr}". Expected WxH such as 1440x900.`);
  const width = Number(match[1]);
  const height = Number(match[2]);
  if (width < 320 || height < 240 || width > 7680 || height > 4320) {
    fail(`Invalid --viewport "${viewportStr}". Dimensions out of range.`);
  }
  return { width, height };
}

async function cmdLaunch(args) {
  const worktree = extractFlag(args, "--worktree");
  const runId =
    extractOption(args, "--run-id") || `${Date.now()}-${randomBytes(2).toString("hex")}`;
  const launchArgs = [...args];
  const isDesign = extractFlag(args, "--design");
  const signedOut = extractFlag(args, "--signed-out");
  const live = extractFlag(args, "--live");
  const local = !isDesign && !live;
  const skipMigrate = extractFlag(args, "--skip-migrate");
  const portStr = extractOption(args, "--port");
  const port = portStr ? Number(portStr) : isDesign ? DEFAULT_DESIGN_PORT : DEFAULT_PORT;
  const viewport = parseViewport(extractOption(args, "--viewport") || "1440x900");
  if (!Number.isInteger(port) || port < 1024 || port > 65535) {
    fail(`Invalid port: ${portStr}`);
  }

  // Refuse to double-drive an already occupied port.
  if ((await isTcpOpen("127.0.0.1", port, 500)) || (await isTcpOpen("::1", port, 500))) {
    fail(
      `Port ${port} is already in use on localhost. Choose another port with --port <n> or stop the existing process first; verify-web refuses to double-drive an unknown server.`,
    );
  }

  if (worktree) {
    if (isDesign && live) fail("Choose either --design or --live.");
    if (existsSync(stateDirFor(runId)))
      fail(`Run ${runId} already exists. Choose another --run-id.`);
    try {
      return launchWorktree(REPO_ROOT, fileURLToPath(import.meta.url), runId, launchArgs);
    } catch (error) {
      fail(error.message);
    }
  }

  await requirePlaywright();

  const env = local ? process.env : loadWebEnv();
  const baseUrl = `http://localhost:${port}`;
  const browserSession = `gb-verify-${runId}`;
  const stateDir = stateDirFor(runId);
  const evidenceDir = join(EVIDENCE_ROOT, runId);
  const logPath = join(stateDir, "server.log");
  const cliConfigPath = join(stateDir, "cli.config.json");
  mkdirSync(stateDir, { recursive: true });
  const temporaryWorktree = process.env.GB_VERIFY_TEMP_WORKTREE === REPO_ROOT;
  // Without a workspace marker Playwright keys sessions by installation path.
  // Both checkouts must find the same browser from the run's scratch directory.
  if (temporaryWorktree) mkdirSync(join(stateDir, ".playwright"));
  mkdirSync(evidenceDir, { recursive: true });

  const clerk = local ? testClerk() : null;
  const user = local && !signedOut ? { id: `user_${crypto.randomUUID()}`, email: "local" } : null;
  const browser = { contextOptions: { viewport } };
  if (local) {
    browser.initPage = [join(WEB_DIR, "e2e/offline.mts")];
    const cookies = sessionCookies(user?.id ?? null, clerk.privateKey, baseUrl);
    browser.contextOptions.storageState = { cookies, origins: [] };
  }
  writeFileSync(cliConfigPath, JSON.stringify({ browser }), { mode: 0o600 });

  let serverPid = null;
  let browserOpenAttempted = false;

  try {
    let clerkUser = user;
    const redisUrl = local ? testRedisUrl : env.REDIS_URL || DEFAULT_REDIS_URL;
    let redisReady = false;

    if (local) {
      redisReady = await checkRedisPing(redisUrl);
    } else if (!isDesign) {
      const missing = [
        "NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY",
        "CLERK_SECRET_KEY",
        "DATABASE_URL",
      ].filter((key) => !env[key]);
      if (missing.length > 0) {
        throw new Error(
          `Missing required env vars in apps/web/.env.local: ${missing.join(", ")}. See apps/web/README.md.`,
        );
      }

      const dbUrl = new URL(env.DATABASE_URL);
      const dbHost = dbUrl.hostname || "127.0.0.1";
      const dbPort = Number(dbUrl.port || 5432);
      if (!(await isTcpOpen(dbHost, dbPort, 2000))) {
        throw new Error(
          `PostgreSQL is not reachable at ${dbHost}:${dbPort}. Start it with \`pnpm web db:start\` before launching.`,
        );
      }
      redisReady = await checkRedisPing(redisUrl, 1500);

      if (!skipMigrate) {
        await execFileAsync("pnpm", ["--filter", "@weng-lab/web", "db:migrate"], {
          cwd: REPO_ROOT,
          env: { ...env, DATABASE_URL: env.DATABASE_URL },
        });
      }

      if (!signedOut) {
        clerkUser = await ensureVerifyClerkUser(env);
      }
    }

    const logFd = openSync(logPath, "a");
    const spawnEnv = {
      ...env,
      REDIS_URL: redisUrl,
      VERCEL_DEPLOYMENT_ID: `verify-${runId}`,
    };
    const spawnArgs = isDesign
      ? [
          "--filter",
          "@weng-lab/web",
          "exec",
          "storybook",
          "dev",
          "--host",
          "localhost",
          "--port",
          String(port),
          "--exact-port",
          "--no-open",
          "--ci",
        ]
      : [
          "--filter",
          "@weng-lab/web",
          "exec",
          "next",
          "dev",
          "--hostname",
          "localhost",
          "--port",
          String(port),
        ];

    const child = spawn(
      local ? process.execPath : "pnpm",
      local ? ["e2e/server.ts", String(port)] : spawnArgs,
      {
        cwd: local ? WEB_DIR : REPO_ROOT,
        env: local ? { ...env, ...clerk.env, GB_E2E_NAMESPACE: `verify-${runId}` } : spawnEnv,
        detached: true,
        stdio: ["ignore", logFd, logFd],
      },
    );
    closeSync(logFd);
    serverPid = child.pid;
    child.unref();

    const readyUrl = isDesign ? baseUrl : `${baseUrl}/browser`;
    await waitForHttpReady(readyUrl, serverPid, logPath, 90_000);

    let baselineSessionIds = [];

    if (isDesign) {
      browserOpenAttempted = true;
      await runPlaywrightCli(browserSession, stateDir, [
        "open",
        baseUrl,
        "--browser=chromium",
        `--config=${cliConfigPath}`,
      ]);
      await runCode(
        browserSession,
        stateDir,
        `async (page) => {
          await page.waitForFunction(
            () => Boolean(document.querySelector('#storybook-explorer-tree') && document.querySelector('iframe#storybook-preview-iframe')),
            undefined,
            { timeout: 60000 }
          );
          return true;
        }`,
      );
    } else if (signedOut || local) {
      browserOpenAttempted = true;
      await runPlaywrightCli(browserSession, stateDir, [
        "open",
        `${baseUrl}/browser`,
        "--browser=chromium",
        `--config=${cliConfigPath}`,
      ]);
      await runCode(
        browserSession,
        stateDir,
        `async (page) => {
          const ready = ${signedOut}
            ? page.getByText("Sign in to open and save sessions.").first()
            : page.getByRole("button", { name: "Account", exact: true });
          await ready.waitFor({ state: "visible", timeout: 60000 });
          return true;
        }`,
      );
    } else {
      const signInToken = await clerkRequest(env.CLERK_SECRET_KEY, "/sign_in_tokens", {
        method: "POST",
        body: { user_id: clerkUser.id, expires_in_seconds: 300 },
      });
      browserOpenAttempted = true;
      await runPlaywrightCli(browserSession, stateDir, [
        "open",
        `${baseUrl}/sign-in?__clerk_ticket=${encodeURIComponent(signInToken.token)}`,
        "--browser=chromium",
        `--config=${cliConfigPath}`,
      ]);
      // Wait for Clerk ticket sign-in to complete and land on /browser with Account controls hydrated.
      await runCode(
        browserSession,
        stateDir,
        `async (page) => {
          await page.waitForFunction(
            () => window.location.pathname.startsWith('/browser') && Boolean(document.querySelector('[aria-label="Account"]')),
            undefined,
            { timeout: 60000 }
          );
          return true;
        }`,
      );
      const existing = await listSessionsInBrowser(browserSession, stateDir);
      baselineSessionIds = existing.sessions.map((s) => s.id);
    }

    const state = {
      runId,
      local,
      mode: isDesign ? "design" : signedOut ? "signed-out" : "signed-in",
      pid: serverPid,
      port,
      baseUrl,
      viewport,
      browserSession,
      redisNamespace: `gb:verify-${runId}`,
      redisReady,
      clerkUserId: clerkUser?.id ?? null,
      clerkEmail: clerkUser?.email ?? null,
      baselineSessionIds,
      evidenceDir,
      logPath,
      worktree: REPO_ROOT,
      temporaryWorktree,
      gitHead: await getGitHead(),
      startedAt: new Date().toISOString(),
    };
    saveState(state);
    console.log(JSON.stringify(state, null, 2));
  } catch (error) {
    if (browserOpenAttempted) {
      await runPlaywrightCli(browserSession, stateDir, ["close"], { allowFail: true });
    }
    if (serverPid) {
      await killProcessGroup(serverPid);
    }
    rmSync(stateDir, { recursive: true, force: true });
    const lockHint =
      !isDesign && existsSync(NEXT_DEV_LOCK)
        ? "\nHint: apps/web/.next/dev/lock exists — another `next dev` instance may already be running in this checkout. Try launch --worktree."
        : "";
    fail(`${error.message}${lockHint}`);
  }
}

async function cmdDoctor(args) {
  const runId = extractOption(args, "--run-id");
  const state = loadState(runId);
  const stateDir = stateDirFor(state.runId);
  const env = state.local ? { DATABASE_URL: postgresUrl, REDIS_URL: testRedisUrl } : loadWebEnv();
  const checks = [];
  let healthy = true;

  const record = (name, ok, detail) => {
    checks.push({ name, ok, detail });
    if (!ok) healthy = false;
  };

  const pidAlive = isPidAlive(state.pid);
  record(
    "server_pid",
    pidAlive,
    pidAlive ? `pid ${state.pid} alive` : `pid ${state.pid} is not running`,
  );

  let httpOk = false;
  let httpDetail = "";
  try {
    const target = state.mode === "design" ? state.baseUrl : `${state.baseUrl}/browser`;
    const res = await fetch(target, { redirect: "manual" });
    httpOk = res.status >= 200 && res.status < 400;
    httpDetail = `${target} -> HTTP ${res.status}`;
  } catch (error) {
    httpDetail = error.message;
  }
  record("http_ready", httpOk, httpDetail);

  if (state.mode !== "design") {
    const dbUrl = new URL(env.DATABASE_URL);
    const pgOk = await isTcpOpen(dbUrl.hostname || "127.0.0.1", Number(dbUrl.port || 5432), 1500);
    record(
      "postgres",
      pgOk,
      pgOk ? `${dbUrl.hostname}:${dbUrl.port || 5432} reachable` : "unreachable",
    );

    const redisUrl = env.REDIS_URL || DEFAULT_REDIS_URL;
    const redisOk = await checkRedisPing(redisUrl, 1500);
    checks.push({
      name: "redis",
      ok: redisOk,
      detail: redisOk
        ? `${new URL(redisUrl).host} PONG (remote control / MCP ready)`
        : "Redis unreachable (sessions still work; remote control / MCP unavailable)",
    });
  }

  const headNow = await getGitHead();
  const headMatches = headNow === state.gitHead;
  checks.push({
    name: "git_head",
    ok: headMatches,
    detail: headMatches ? headNow : `launched at ${state.gitHead}, checkout is now ${headNow}`,
  });

  const ffmpegOk = await isBinaryAvailable("ffmpeg", ["-version"]);
  checks.push({
    name: "ffmpeg",
    ok: ffmpegOk,
    detail: ffmpegOk
      ? "ffmpeg available (video recording ready)"
      : "ffmpeg not on PATH (screenshots work; install ffmpeg for video recording)",
  });

  let currentUrl = "";
  try {
    const url = await runCode(state.browserSession, stateDir, "async (page) => page.url()");
    currentUrl = typeof url === "string" ? url : "";
    const sameOrigin = currentUrl.startsWith(state.baseUrl);
    record("browser_session", sameOrigin, `session ${state.browserSession} at ${currentUrl}`);
  } catch (error) {
    record("browser_session", false, error.message);
  }

  if (state.mode === "signed-in" && currentUrl.startsWith(state.baseUrl)) {
    const authProbe = await listSessionsInBrowser(state.browserSession, stateDir);
    record(
      "auth",
      authProbe.ok,
      authProbe.ok
        ? `signed in as ${state.clerkEmail} (${authProbe.sessions.length} saved session(s))`
        : `/api/sessions returned HTTP ${authProbe.status}`,
    );
  } else if (state.mode === "signed-out" && currentUrl.startsWith(state.baseUrl)) {
    const authProbe = await listSessionsInBrowser(state.browserSession, stateDir);
    const isOut = authProbe.status === 401;
    record(
      "auth",
      isOut,
      isOut ? "signed out (/api/sessions -> 401)" : `unexpected status ${authProbe.status}`,
    );
  }

  const summary = {
    healthy,
    runId: state.runId,
    mode: state.mode,
    baseUrl: state.baseUrl,
    evidenceDir: state.evidenceDir,
    checks,
  };
  console.log(JSON.stringify(summary, null, 2));
  if (!healthy) process.exit(1);
}

// ---------------------------------------------------------------------------
// Playwright step compiler (shared by `browser` compat commands and `replay`)
// ---------------------------------------------------------------------------

const FIND_KINDS = new Set(["role", "label", "placeholder", "text", "testid", "title", "alt"]);
const FIND_ACTIONS = new Set([
  "click",
  "dblclick",
  "hover",
  "fill",
  "type",
  "check",
  "uncheck",
  "select",
  "press",
  "focus",
  "scrollintoview",
  "text",
]);

function parsePositiveIntOption(value, flag, { min = 0, max = 60_000 } = {}) {
  const num = Number(value);
  if (!Number.isInteger(num) || num < min || num > max) {
    fail(`Invalid ${flag} "${value}". Expected an integer between ${min} and ${max}.`);
  }
  return num;
}

function parseFiniteNumber(value, label) {
  const num = Number(value);
  if (!Number.isFinite(num)) {
    throw new Error(`Invalid ${label} "${value}": expected a number.`);
  }
  return num;
}

function parseFindStep(step) {
  const kind = step[1];
  if (!FIND_KINDS.has(kind)) {
    throw new Error(`Unsupported find kind "${kind ?? ""}".`);
  }
  const target = step[2];
  const action = step[3];
  if (target === undefined || !action || !FIND_ACTIONS.has(action)) {
    throw new Error(
      `Invalid find command "${step.join(" ")}". Expected: find ${kind} <target> <action> [options] [value].`,
    );
  }

  let name;
  let exact = false;
  let nth;
  let first = false;
  let last = false;
  let button;
  const positionals = [];

  for (let i = 4; i < step.length; i += 1) {
    const tok = step[i];
    if (tok === "--name") {
      if (i + 1 >= step.length) throw new Error("Missing value for --name");
      name = step[++i];
    } else if (tok === "--exact") {
      exact = true;
    } else if (tok === "--first") {
      first = true;
    } else if (tok === "--last") {
      last = true;
    } else if (tok === "--nth") {
      if (i + 1 >= step.length) throw new Error("Missing value for --nth");
      const n = Number(step[++i]);
      if (!Number.isInteger(n) || n < 0) throw new Error(`Invalid --nth "${step[i]}"`);
      nth = n;
    } else if (tok === "--button") {
      if (i + 1 >= step.length) throw new Error("Missing value for --button");
      button = step[++i];
    } else if (tok === "--human") {
      // Handled natively by Playwright showActions during recording.
    } else if (tok.startsWith("--")) {
      throw new Error(`Unknown find option "${tok}"`);
    } else {
      positionals.push(tok);
    }
  }

  let locatorExpr;
  if (kind === "role") {
    const roleOpts = {};
    if (name !== undefined) roleOpts.name = name;
    if (exact) roleOpts.exact = true;
    locatorExpr =
      Object.keys(roleOpts).length > 0
        ? `page.getByRole(${JSON.stringify(target)}, ${JSON.stringify(roleOpts)})`
        : `page.getByRole(${JSON.stringify(target)})`;
  } else if (kind === "label") {
    locatorExpr = exact
      ? `page.getByLabel(${JSON.stringify(target)}, { exact: true })`
      : `page.getByLabel(${JSON.stringify(target)})`;
  } else if (kind === "placeholder") {
    locatorExpr = exact
      ? `page.getByPlaceholder(${JSON.stringify(target)}, { exact: true })`
      : `page.getByPlaceholder(${JSON.stringify(target)})`;
  } else if (kind === "text") {
    locatorExpr = exact
      ? `page.getByText(${JSON.stringify(target)}, { exact: true })`
      : `page.getByText(${JSON.stringify(target)})`;
  } else if (kind === "testid") {
    locatorExpr = `page.getByTestId(${JSON.stringify(target)})`;
  } else if (kind === "title") {
    locatorExpr = exact
      ? `page.getByTitle(${JSON.stringify(target)}, { exact: true })`
      : `page.getByTitle(${JSON.stringify(target)})`;
  } else {
    locatorExpr = exact
      ? `page.getByAltText(${JSON.stringify(target)}, { exact: true })`
      : `page.getByAltText(${JSON.stringify(target)})`;
  }

  if (first) locatorExpr += ".first()";
  else if (last) locatorExpr += ".last()";
  else if (nth !== undefined) locatorExpr += `.nth(${nth})`;

  const value = positionals[0];
  if (
    (action === "fill" || action === "type" || action === "select" || action === "press") &&
    value === undefined
  ) {
    throw new Error(`Missing value for \`find ${kind} ... ${action}\`.`);
  }
  if (positionals.length > 1) {
    throw new Error(`Unexpected extra arguments in \`find\`: ${positionals.slice(1).join(" ")}`);
  }

  return { locatorExpr, action, value, button };
}

function compileLocatorAction(locatorExpr, action, value, button) {
  switch (action) {
    case "click":
      return button
        ? `await (${locatorExpr}).click({ button: ${JSON.stringify(button)} });`
        : `await (${locatorExpr}).click();`;
    case "dblclick":
      return `await (${locatorExpr}).dblclick();`;
    case "hover":
      return `await (${locatorExpr}).hover();`;
    case "fill":
      return `await smartFill(${locatorExpr}, ${JSON.stringify(value)});`;
    case "type":
      return `await smartType(${locatorExpr}, ${JSON.stringify(value)});`;
    case "check":
      return `await (${locatorExpr}).check();`;
    case "uncheck":
      return `await (${locatorExpr}).uncheck();`;
    case "select":
      return `await (${locatorExpr}).selectOption(${JSON.stringify(value)});`;
    case "press":
      return `await (${locatorExpr}).press(${JSON.stringify(value)});`;
    case "focus":
      return `await (${locatorExpr}).focus();`;
    case "scrollintoview":
      return `await (${locatorExpr}).scrollIntoViewIfNeeded();`;
    case "text":
      return `lastResult = await (${locatorExpr}).innerText();`;
    default:
      throw new Error(`Unsupported locator action "${action}".`);
  }
}

function stripHumanFlags(args) {
  return args.filter((arg) => arg !== "--human");
}

function compileStepToJs(step) {
  const [verb, ...rest] = step;
  switch (verb) {
    case "find": {
      const { locatorExpr, action, value, button } = parseFindStep(step);
      return compileLocatorAction(locatorExpr, action, value, button);
    }
    case "wait": {
      if (rest.length === 0) throw new Error("Missing argument for `wait`.");
      if (rest.length === 1 && /^\d+$/.test(rest[0])) {
        return `await page.waitForTimeout(${Number(rest[0])});`;
      }
      if (rest[0] === "--text") {
        if (rest[1] === undefined) throw new Error("Missing text for `wait --text`.");
        return `await page.getByText(${JSON.stringify(rest[1])}).first().waitFor({ state: "visible", timeout: ${DEFAULT_STEP_TIMEOUT_MS} });`;
      }
      if (rest[0] === "--fn") {
        if (rest[1] === undefined) throw new Error("Missing expression for `wait --fn`.");
        return `await page.waitForFunction(${JSON.stringify(`Boolean(${rest[1]})`)}, undefined, { timeout: ${DEFAULT_STEP_TIMEOUT_MS} });`;
      }
      if (rest[0] === "--url") {
        if (rest[1] === undefined) throw new Error("Missing pattern for `wait --url`.");
        const pat = rest[1];
        if (pat.includes("*")) {
          return `await page.waitForURL(${JSON.stringify(pat)}, { timeout: ${DEFAULT_STEP_TIMEOUT_MS} });`;
        }
        return `await page.waitForURL((u) => u.href.includes(${JSON.stringify(pat)}), { timeout: ${DEFAULT_STEP_TIMEOUT_MS} });`;
      }
      if (rest[0] === "--load") {
        const loadState = rest[1] || "load";
        if (!["load", "domcontentloaded", "networkidle"].includes(loadState)) {
          throw new Error(`Invalid \`wait --load\` state "${loadState}".`);
        }
        return `await page.waitForLoadState(${JSON.stringify(loadState)}, { timeout: ${DEFAULT_STEP_TIMEOUT_MS} });`;
      }
      if (rest[0].startsWith("--")) {
        throw new Error(`Unknown \`wait\` option "${rest[0]}".`);
      }
      return `await page.locator(${JSON.stringify(rest[0])}).first().waitFor({ state: "visible", timeout: ${DEFAULT_STEP_TIMEOUT_MS} });`;
    }
    case "click": {
      const cleaned = stripHumanFlags(rest);
      const sel = cleaned[0];
      if (!sel) throw new Error("Missing selector for `click`.");
      let button;
      if (cleaned[1] === "--button" && cleaned[2]) button = cleaned[2];
      else if (cleaned[1] && !cleaned[1].startsWith("--")) button = cleaned[1];
      return compileLocatorAction(
        `page.locator(${JSON.stringify(sel)})`,
        "click",
        undefined,
        button,
      );
    }
    case "dblclick": {
      const sel = stripHumanFlags(rest)[0];
      if (!sel) throw new Error("Missing selector for `dblclick`.");
      return `await page.locator(${JSON.stringify(sel)}).dblclick();`;
    }
    case "hover": {
      const sel = stripHumanFlags(rest)[0];
      if (!sel) throw new Error("Missing selector for `hover`.");
      return `await page.locator(${JSON.stringify(sel)}).hover();`;
    }
    case "fill": {
      const [sel, val] = rest;
      if (!sel || val === undefined) throw new Error("Usage: fill <selector> <value>");
      return `await smartFill(page.locator(${JSON.stringify(sel)}), ${JSON.stringify(val)});`;
    }
    case "type": {
      if (rest.length === 1) {
        return `await page.keyboard.type(${JSON.stringify(rest[0])}, { delay: recorded ? ${VISIBLE_TYPING_DELAY_MS} : 0 });`;
      }
      if (rest.length === 2) {
        return `await smartType(page.locator(${JSON.stringify(rest[0])}), ${JSON.stringify(rest[1])});`;
      }
      throw new Error("Usage: type <text> OR type <selector> <text>");
    }
    case "keyboard": {
      const [sub, arg] = rest;
      if (sub === "type" && arg !== undefined) {
        return `await page.keyboard.type(${JSON.stringify(arg)}, { delay: recorded ? ${VISIBLE_TYPING_DELAY_MS} : 0 });`;
      }
      if (sub === "press" && arg !== undefined) {
        return `await page.keyboard.press(${JSON.stringify(arg)});`;
      }
      if (sub === "down" && arg !== undefined) {
        return `await page.keyboard.down(${JSON.stringify(arg)});`;
      }
      if (sub === "up" && arg !== undefined) {
        return `await page.keyboard.up(${JSON.stringify(arg)});`;
      }
      throw new Error(`Unsupported keyboard subcommand "${step.join(" ")}".`);
    }
    case "press": {
      if (!rest[0]) throw new Error("Missing key for `press`.");
      return `await page.keyboard.press(${JSON.stringify(rest[0])});`;
    }
    case "keydown": {
      if (!rest[0]) throw new Error("Missing key for `keydown`.");
      return `await page.keyboard.down(${JSON.stringify(rest[0])});`;
    }
    case "keyup": {
      if (!rest[0]) throw new Error("Missing key for `keyup`.");
      return `await page.keyboard.up(${JSON.stringify(rest[0])});`;
    }
    case "check": {
      if (!rest[0]) throw new Error("Missing selector for `check`.");
      return `await page.locator(${JSON.stringify(rest[0])}).check();`;
    }
    case "uncheck": {
      if (!rest[0]) throw new Error("Missing selector for `uncheck`.");
      return `await page.locator(${JSON.stringify(rest[0])}).uncheck();`;
    }
    case "select": {
      if (!rest[0] || rest[1] === undefined) throw new Error("Usage: select <selector> <value>");
      return `await page.locator(${JSON.stringify(rest[0])}).selectOption(${JSON.stringify(rest[1])});`;
    }
    case "focus": {
      if (!rest[0]) throw new Error("Missing selector for `focus`.");
      return `await page.locator(${JSON.stringify(rest[0])}).focus();`;
    }
    case "scrollintoview": {
      if (!rest[0]) throw new Error("Missing selector for `scrollintoview`.");
      return `await page.locator(${JSON.stringify(rest[0])}).scrollIntoViewIfNeeded();`;
    }
    case "drag": {
      const cleaned = stripHumanFlags(rest);
      const [src, dst] = cleaned;
      if (!src || !dst) throw new Error("Usage: drag <srcSelector> <dstSelector>");
      return `await page.locator(${JSON.stringify(src)}).dragTo(page.locator(${JSON.stringify(dst)}));`;
    }
    case "upload": {
      const [sel, ...files] = rest;
      if (!sel || files.length === 0) throw new Error("Usage: upload <selector> <file...>");
      return `await page.locator(${JSON.stringify(sel)}).setInputFiles(${JSON.stringify(files)});`;
    }
    case "download": {
      const [sel, outPath] = rest;
      if (!sel || !outPath) throw new Error("Usage: download <selector> <outPath>");
      return `{
        const [dl] = await Promise.all([
          page.waitForEvent("download", { timeout: ${DEFAULT_STEP_TIMEOUT_MS} }),
          page.locator(${JSON.stringify(sel)}).click(),
        ]);
        await dl.saveAs(${JSON.stringify(outPath)});
        lastResult = ${JSON.stringify(outPath)};
      }`;
    }
    case "mouse": {
      const [sub, a, b] = rest;
      if (sub === "move") {
        const x = parseFiniteNumber(a, "x");
        const y = parseFiniteNumber(b, "y");
        return `await page.mouse.move(${x}, ${y});`;
      }
      if (sub === "down") {
        return a
          ? `await page.mouse.down({ button: ${JSON.stringify(a)} });`
          : `await page.mouse.down();`;
      }
      if (sub === "up") {
        return a
          ? `await page.mouse.up({ button: ${JSON.stringify(a)} });`
          : `await page.mouse.up();`;
      }
      if (sub === "wheel") {
        const dx = parseFiniteNumber(a, "dx");
        const dy = parseFiniteNumber(b, "dy");
        return `await page.mouse.wheel(${dx}, ${dy});`;
      }
      throw new Error(`Unsupported mouse subcommand "${step.join(" ")}".`);
    }
    case "mousemove": {
      const x = parseFiniteNumber(rest[0], "x");
      const y = parseFiniteNumber(rest[1], "y");
      return `await page.mouse.move(${x}, ${y});`;
    }
    case "mousedown":
      return rest[0]
        ? `await page.mouse.down({ button: ${JSON.stringify(rest[0])} });`
        : `await page.mouse.down();`;
    case "mouseup":
      return rest[0]
        ? `await page.mouse.up({ button: ${JSON.stringify(rest[0])} });`
        : `await page.mouse.up();`;
    case "mousewheel": {
      const dx = parseFiniteNumber(rest[0], "dx");
      const dy = parseFiniteNumber(rest[1], "dy");
      return `await page.mouse.wheel(${dx}, ${dy});`;
    }
    case "scroll": {
      const dir = rest[0];
      const amount = parseFiniteNumber(rest[1] ?? "300", "scroll pixels");
      if (dir === "down") return `await page.mouse.wheel(0, ${amount});`;
      if (dir === "up") return `await page.mouse.wheel(0, ${-amount});`;
      if (dir === "right") return `await page.mouse.wheel(${amount}, 0);`;
      if (dir === "left") return `await page.mouse.wheel(${-amount}, 0);`;
      throw new Error(
        `Unsupported scroll direction "${dir ?? ""}". Expected up, down, left, or right.`,
      );
    }
    case "open":
    case "goto": {
      if (!rest[0]) throw new Error(`Missing URL for \`${verb}\`.`);
      return `await page.goto(${JSON.stringify(rest[0])});`;
    }
    case "reload":
      return `await page.reload();`;
    case "back":
    case "go-back":
      return `await page.goBack();`;
    case "forward":
    case "go-forward":
      return `await page.goForward();`;
    case "eval": {
      if (!rest[0]) throw new Error("Missing expression for `eval`.");
      return `lastResult = await page.evaluate(${JSON.stringify(`(${rest[0]})`)});`;
    }
    case "get": {
      if (rest[0] === "url") return `lastResult = page.url();`;
      if (rest[0] === "title") return `lastResult = await page.title();`;
      throw new Error(`Unsupported \`get\` target "${rest[0] ?? ""}". Expected url or title.`);
    }
    case "set": {
      if (rest[0] === "viewport") {
        const w = parseFiniteNumber(rest[1], "width");
        const h = parseFiniteNumber(rest[2], "height");
        return `await page.setViewportSize({ width: ${Math.round(w)}, height: ${Math.round(h)} });`;
      }
      throw new Error(`Unsupported \`set\` target "${rest[0] ?? ""}".`);
    }
    case "resize": {
      const w = parseFiniteNumber(rest[0], "width");
      const h = parseFiniteNumber(rest[1], "height");
      return `await page.setViewportSize({ width: ${Math.round(w)}, height: ${Math.round(h)} });`;
    }
    default:
      throw new Error(`Unsupported replay step command "${verb}".`);
  }
}

function buildStepRunnerSource(
  steps,
  {
    recorded = false,
    frameSinkUrl = null,
    frameSinkToken = null,
    viewport = { width: 1440, height: 900 },
    fps = 30,
    showCursor = true,
    paceMs = 0,
    endPauseMs = 0,
  } = {},
) {
  const compiled = steps.map((step, index) => ({
    index,
    label: redactSecrets(step.join(" ")),
    code: compileStepToJs(step),
    step,
  }));

  const actionDurationMs = Math.max(250, Math.min(paceMs > 0 ? paceMs : 400, 420));
  const openingHoldMs =
    recorded && paceMs > 0 && steps.length > 0 && !isNumericWaitStep(steps[0])
      ? Math.min(paceMs, 350)
      : 0;

  const lines = [];
  lines.push("async (page) => {");
  lines.push(`  const recorded = ${JSON.stringify(recorded)};`);
  lines.push(`  const showCursor = ${JSON.stringify(Boolean(recorded && showCursor))};`);
  lines.push(`  const actionDurationMs = ${actionDurationMs};`);
  lines.push(`  let lastResult = null;`);
  lines.push(`  let actionsEnabled = false;`);
  lines.push(`  const enableActions = async () => {`);
  lines.push(`    if (!showCursor || actionsEnabled) return;`);
  lines.push(`    await page.screencast.showActions({`);
  lines.push(`      cursor: "pointer",`);
  lines.push(`      duration: actionDurationMs,`);
  lines.push(`      style: {`);
  lines.push(`        title: "display: none",`);
  lines.push(
    `        point: "width: 14px; height: 14px; border-radius: 50%; background: rgba(37, 99, 235, 0.35); border: 2px solid rgba(37, 99, 235, 0.85);",`,
  );
  lines.push(`      },`);
  lines.push(`    });`);
  lines.push(`    actionsEnabled = true;`);
  lines.push(`  };`);
  lines.push(`  const disableActions = async () => {`);
  lines.push(`    if (!actionsEnabled) return;`);
  lines.push(`    await page.screencast.hideActions();`);
  lines.push(`    actionsEnabled = false;`);
  lines.push(`  };`);
  lines.push(`  const isVisibleTypingCandidate = (value) => {`);
  lines.push(`    if (typeof value !== "string") return false;`);
  lines.push(
    `    if (value.length === 0 || value.length > ${VISIBLE_TYPING_MAX_CHARS}) return false;`,
  );
  lines.push(
    `    if (value.includes("\\n") || value.includes("\\r") || value.includes("\\t")) return false;`,
  );
  lines.push(`    const trimmed = value.trim();`);
  lines.push(`    if (/^https?:\\/\\//i.test(trimmed)) return false;`);
  lines.push(`    if (/^chr[\\w.]+:\\d/i.test(trimmed)) return false;`);
  lines.push(`    return true;`);
  lines.push(`  };`);
  lines.push(`  const clearIfNonEmpty = async (locator) => {`);
  lines.push(`    const existing = await locator.inputValue().catch(() => "");`);
  lines.push(`    if (existing.length > 0) {`);
  lines.push(`      const wasEnabled = actionsEnabled;`);
  lines.push(`      if (wasEnabled) await disableActions();`);
  lines.push(`      await locator.fill("");`);
  lines.push(`      if (wasEnabled) await enableActions();`);
  lines.push(`    }`);
  lines.push(`  };`);
  lines.push(`  const smartType = async (locator, value) => {`);
  lines.push(`    if (recorded) {`);
  lines.push(`      await clearIfNonEmpty(locator);`);
  lines.push(
    `      await locator.pressSequentially(value, { delay: ${VISIBLE_TYPING_DELAY_MS} });`,
  );
  lines.push(`    } else {`);
  lines.push(`      await locator.fill(value);`);
  lines.push(`    }`);
  lines.push(`  };`);
  lines.push(`  const smartFill = async (locator, value) => {`);
  lines.push(`    if (recorded && isVisibleTypingCandidate(value)) {`);
  lines.push(`      await smartType(locator, value);`);
  lines.push(`    } else {`);
  lines.push(`      await locator.fill(value);`);
  lines.push(`    }`);
  lines.push(`  };`);

  if (recorded && frameSinkUrl) {
    const evenWidth = Math.max(2, viewport.width - (viewport.width % 2));
    const evenHeight = Math.max(2, viewport.height - (viewport.height % 2));
    lines.push(`  const frameSinkUrl = ${JSON.stringify(frameSinkUrl)};`);
    lines.push(`  const frameSinkToken = ${JSON.stringify(frameSinkToken)};`);
    lines.push(`  let inFlight = null;`);
    lines.push(`  let queuedFrame = null;`);
    lines.push(`  let frameErrors = 0;`);
    lines.push(`  const postFrame = (buf) => {`);
    lines.push(`    if (inFlight) {`);
    lines.push(`      queuedFrame = buf;`);
    lines.push(`      return;`);
    lines.push(`    }`);
    lines.push(`    const send = async (initial) => {`);
    lines.push(`      let current = initial;`);
    lines.push(`      while (current) {`);
    lines.push(`        try {`);
    lines.push(`          await fetch(frameSinkUrl, {`);
    lines.push(`            method: "POST",`);
    lines.push(
      `            headers: { "x-verify-token": frameSinkToken, "content-type": "image/jpeg" },`,
    );
    lines.push(`            body: current,`);
    lines.push(`          });`);
    lines.push(`        } catch {`);
    lines.push(`          frameErrors += 1;`);
    lines.push(`        }`);
    lines.push(`        current = queuedFrame;`);
    lines.push(`        queuedFrame = null;`);
    lines.push(`      }`);
    lines.push(`      inFlight = null;`);
    lines.push(`    };`);
    lines.push(`    inFlight = send(buf);`);
    lines.push(`  };`);
    lines.push(`  const flushFrames = async () => {`);
    lines.push(`    while (inFlight) await inFlight;`);
    lines.push(`  };`);
    lines.push(
      `  const vp = page.viewportSize() || { width: ${evenWidth}, height: ${evenHeight} };`,
    );
    lines.push(`  const recWidth = Math.max(2, vp.width - (vp.width % 2));`);
    lines.push(`  const recHeight = Math.max(2, vp.height - (vp.height % 2));`);
    lines.push(`  const seed = await page.screenshot({ type: "jpeg", quality: 85 });`);
    lines.push(`  postFrame(seed);`);
    lines.push(`  await flushFrames();`);
    lines.push(`  await page.screencast.start({`);
    lines.push(`    size: { width: recWidth, height: recHeight },`);
    lines.push(`    fps: ${fps},`);
    lines.push(`    quality: 85,`);
    lines.push(`    onFrame: ({ data }) => postFrame(data),`);
    lines.push(`  });`);
  }

  lines.push(`  try {`);
  if (openingHoldMs > 0) {
    lines.push(`    await page.waitForTimeout(${openingHoldMs});`);
  }
  if (recorded && showCursor) {
    lines.push(`    await enableActions();`);
  }

  for (let i = 0; i < compiled.length; i += 1) {
    const { index, label, code, step } = compiled[i];
    const next = compiled[i + 1]?.step;
    lines.push(`    try {`);
    lines.push(`      ${code}`);
    lines.push(`    } catch (err) {`);
    lines.push(
      `      throw new Error(${JSON.stringify(`Replay failed at step ${index + 1} (${label}): `)} + (err?.message || String(err)));`,
    );
    lines.push(`    }`);

    if (recorded && paceMs > 0 && next) {
      if (isConditionWaitStep(step) && !isNumericWaitStep(next)) {
        lines.push(`    await page.waitForTimeout(${paceMs});`);
      } else if (INTERACTION_VERBS.has(step[0]) && next[0] !== "wait") {
        const betweenMs = showCursor ? Math.round(paceMs * 0.5) : paceMs;
        if (betweenMs > 0) {
          lines.push(`    await page.waitForTimeout(${betweenMs});`);
        }
      }
    }
  }

  if (recorded && endPauseMs > 0) {
    const lastStep = steps[steps.length - 1];
    const existingTrailingMs = lastStep && isNumericWaitStep(lastStep) ? Number(lastStep[1]) : 0;
    const remainingEndMs = endPauseMs - existingTrailingMs;
    if (remainingEndMs > 0) {
      lines.push(`    await page.waitForTimeout(${remainingEndMs});`);
    }
  }

  if (recorded && frameSinkUrl) {
    lines.push(`    return { ok: true, lastResult, frameErrors };`);
    lines.push(`  } finally {`);
    lines.push(`    await disableActions().catch(() => {});`);
    lines.push(`    await page.screencast.stop().catch(() => {});`);
    lines.push(`    await flushFrames();`);
    lines.push(`  }`);
  } else {
    lines.push(`    return { ok: true, lastResult };`);
    lines.push(`  } finally {}`);
  }
  lines.push("}");

  return lines.join("\n");
}

// ---------------------------------------------------------------------------
// `browser` subcommand (Playwright CLI + verify-web locator/wait compatibility)
// ---------------------------------------------------------------------------

function isCompatFindCommand(args) {
  if (args[0] !== "find") return false;
  const kind = args[1];
  if (!FIND_KINDS.has(kind)) return false;
  if (kind === "text") {
    return args.length >= 4 && FIND_ACTIONS.has(args[3]);
  }
  return true;
}

async function cmdBrowser(args) {
  const runId = extractOption(args, "--run-id");
  const state = loadState(runId);
  const stateDir = stateDirFor(state.runId);
  const forwarded = args[0] === "--" ? args.slice(1) : args;
  if (forwarded.length === 0) {
    fail("Usage: verify-web.mjs browser [--run-id <id>] <command args...>");
  }

  const verb = forwarded[0];

  if (verb === "errors") {
    const { stdout } = await runPlaywrightCli(
      state.browserSession,
      stateDir,
      ["console", "error"],
      { raw: true },
    );
    const trimmed = stdout.trim();
    if (
      !trimmed ||
      /(?:^|\()Errors:\s*0\b/.test(trimmed) ||
      /Returning\s+0\s+messages\b/.test(trimmed)
    ) {
      return;
    }
    console.log(trimmed);
    return;
  }

  // Compatibility commands compiled to a single Playwright `run-code` step.
  const isCompatRunCode =
    isCompatFindCommand(forwarded) ||
    verb === "wait" ||
    verb === "get" ||
    verb === "focus" ||
    verb === "download" ||
    verb === "keyboard" ||
    (verb === "type" && forwarded.length === 2) ||
    (verb === "scroll" && forwarded.length >= 2) ||
    verb === "scrollintoview" ||
    (verb === "set" && forwarded[1] === "viewport");

  if (isCompatRunCode) {
    let source;
    try {
      source = buildStepRunnerSource([forwarded], { recorded: false });
    } catch (error) {
      fail(error.message);
    }
    const result = await runCode(state.browserSession, stateDir, source);
    if (result && result.lastResult !== null && result.lastResult !== undefined) {
      if (typeof result.lastResult === "string") console.log(result.lastResult);
      else console.log(JSON.stringify(result.lastResult));
    }
    return;
  }

  // Translate legacy single-verb aliases directly onto Playwright CLI.
  let cliArgs = [...forwarded];
  if (verb === "snapshot") {
    cliArgs = ["snapshot", ...forwarded.slice(1).filter((a) => a !== "-i")];
  } else if (verb === "open") {
    cliArgs = ["goto", ...forwarded.slice(1)];
  } else if (verb === "back") {
    cliArgs = ["go-back", ...forwarded.slice(1)];
  } else if (verb === "forward") {
    cliArgs = ["go-forward", ...forwarded.slice(1)];
  } else if (verb === "mouse") {
    const sub = forwarded[1];
    if (sub === "move") cliArgs = ["mousemove", ...forwarded.slice(2)];
    else if (sub === "down") cliArgs = ["mousedown", ...forwarded.slice(2)];
    else if (sub === "up") cliArgs = ["mouseup", ...forwarded.slice(2)];
    else if (sub === "wheel") cliArgs = ["mousewheel", ...forwarded.slice(2)];
  } else if (verb === "click" || verb === "drag") {
    cliArgs = [verb, ...stripHumanFlags(forwarded.slice(1))];
  }

  mkdirSync(stateDir, { recursive: true });
  const child = spawn(playwrightCommand(), ["cli", `-s=${state.browserSession}`, ...cliArgs], {
    cwd: stateDir,
    env: browserEnv(),
    stdio: "inherit",
  });
  await new Promise((resolveExit, rejectExit) => {
    child.once("error", rejectExit);
    child.once("exit", (code) => {
      if (code === 0) resolveExit();
      else process.exit(code ?? 1);
    });
  });
}

// ---------------------------------------------------------------------------
// Evidence capture: screenshot, snapshot, record, replay
// ---------------------------------------------------------------------------

function safeArtifactPath(evidenceDir, name, ext) {
  if (!name) fail("Missing artifact name.");
  const normalized = name.replace(/^\/+/, "");
  const fileName = normalized.endsWith(ext) ? normalized : `${normalized}${ext}`;
  const fullPath = resolve(evidenceDir, fileName);
  if (!fullPath.startsWith(resolve(evidenceDir))) {
    fail(`Artifact path must stay inside ${evidenceDir}`);
  }
  mkdirSync(dirname(fullPath), { recursive: true });
  return fullPath;
}

async function cmdScreenshot(args) {
  const runId = extractOption(args, "--run-id");
  const full = extractFlag(args, "--full");
  if (extractFlag(args, "--annotate")) {
    fail(
      "`screenshot --annotate` is not supported on Playwright CLI. Capture a normal screenshot and use `verify-web.mjs snapshot <name>` (or `browser snapshot --boxes`) for element refs and bounding boxes.",
    );
  }
  const unknownFlag = args.find((arg) => arg.startsWith("--"));
  if (unknownFlag) fail(`Unknown option for screenshot: ${unknownFlag}`);
  const state = loadState(runId);
  const stateDir = stateDirFor(state.runId);
  const name = args[0];
  const outPath = safeArtifactPath(state.evidenceDir, name, ".png");
  const cmdArgs = ["screenshot", `--filename=${outPath}`, ...(full ? ["--full-page"] : [])];
  await runPlaywrightCli(state.browserSession, stateDir, cmdArgs);
  console.log(outPath);
}

async function cmdSnapshot(args) {
  const runId = extractOption(args, "--run-id");
  if (extractFlag(args, "--full")) {
    fail(
      "`snapshot --full` is no longer supported because Playwright CLI `verify-web.mjs snapshot <name>` already captures the full ARIA tree (use `browser snapshot --depth <n>` if you need a shallower tree).",
    );
  }
  const unknownFlag = args.find((arg) => arg.startsWith("--"));
  if (unknownFlag) fail(`Unknown option for snapshot: ${unknownFlag}`);
  const state = loadState(runId);
  const stateDir = stateDirFor(state.runId);
  const name = args[0];
  const outPath = safeArtifactPath(state.evidenceDir, name, ".aria.txt");
  const { stdout } = await runPlaywrightCli(state.browserSession, stateDir, ["snapshot"], {
    raw: true,
  });
  writeFileSync(outPath, stdout, "utf8");
  console.log(outPath);
}

function resolveVideoPath(evidenceDir, name, explicitFormat) {
  if (!name) fail("Missing recording name.");
  const lower = name.toLowerCase();
  if (lower.endsWith(".mp4") || lower.endsWith(".webm")) {
    const ext = lower.endsWith(".webm") ? ".webm" : ".mp4";
    return {
      outPath: safeArtifactPath(evidenceDir, name, ext),
      format: ext.slice(1),
    };
  }
  const format = explicitFormat || "mp4";
  if (format !== "mp4" && format !== "webm") {
    fail(`Invalid --format "${format}". Expected mp4 or webm.`);
  }
  return {
    outPath: safeArtifactPath(evidenceDir, name, `.${format}`),
    format,
  };
}

const INTERACTION_VERBS = new Set([
  "click",
  "dblclick",
  "find",
  "fill",
  "type",
  "keyboard",
  "press",
  "check",
  "uncheck",
  "select",
  "drag",
  "hover",
  "scroll",
  "scrollintoview",
  "upload",
  "mouse",
  "mousemove",
  "mousedown",
  "mouseup",
  "mousewheel",
  "open",
  "goto",
  "back",
  "go-back",
  "forward",
  "go-forward",
  "reload",
]);

function isNumericWaitStep(step) {
  return step[0] === "wait" && step.length === 2 && /^\d+$/.test(step[1]);
}

function isConditionWaitStep(step) {
  return step[0] === "wait" && !isNumericWaitStep(step);
}

function loadReplaySteps(scriptArg) {
  if (!scriptArg) {
    fail(
      "Usage: verify-web.mjs replay [--run-id <id>] <script.json | -> [--record <name>] [--pace <ms>] [--end-pause <ms>] [--fps <n>] [--no-cursor] [--no-contact-sheet] [--format mp4|webm]",
    );
  }
  let raw;
  if (scriptArg === "-") {
    raw = readFileSync(0, "utf8");
  } else {
    if (!existsSync(scriptArg)) fail(`Replay script not found: ${scriptArg}`);
    raw = readFileSync(scriptArg, "utf8");
  }
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    fail(`Invalid JSON in replay script (${scriptArg}): ${error.message}`);
  }
  if (!Array.isArray(parsed) || parsed.length === 0) {
    fail("Replay script must be a non-empty JSON array of command arrays.");
  }
  for (let i = 0; i < parsed.length; i += 1) {
    const step = parsed[i];
    if (
      !Array.isArray(step) ||
      step.length === 0 ||
      step.some((part) => typeof part !== "string")
    ) {
      fail(`Replay step ${i + 1} must be a non-empty array of strings.`);
    }
    if (step[0] === "record" || step[0] === "close") {
      fail(
        `Replay step ${i + 1} cannot call "${step[0]}"; let verify-web manage recording and session lifecycle.`,
      );
    }
  }
  return parsed;
}

async function generateContactSheet(videoPath, contactSheetPath) {
  // Sample frame 0, visual scene changes, and periodic holds into a 4x4 grid.
  const vf =
    "select='eq(n,0)+gt(scene,0.01)+isnan(prev_selected_t)+gte(t-prev_selected_t,1.2)',scale=480:-1:force_original_aspect_ratio=decrease,tile=4x4";
  try {
    await execFileAsync(
      "ffmpeg",
      [
        "-y",
        "-loglevel",
        "error",
        "-i",
        videoPath,
        "-vf",
        vf,
        "-fps_mode",
        "vfr",
        "-frames:v",
        "1",
        "-update",
        "1",
        contactSheetPath,
      ],
      { cwd: REPO_ROOT, timeout: 30_000 },
    );
  } catch {
    rmSync(contactSheetPath, { force: true });
  }
}

async function startScreencastPipe({ outPath, format, fps, onError } = {}) {
  const ffmpegArgs =
    format === "webm"
      ? [
          "-y",
          "-loglevel",
          "error",
          "-f",
          "image2pipe",
          "-vcodec",
          "mjpeg",
          "-framerate",
          String(fps),
          "-i",
          "pipe:0",
          "-c:v",
          "libvpx-vp9",
          "-crf",
          "30",
          "-b:v",
          "0",
          "-pix_fmt",
          "yuv420p",
          "-r",
          String(fps),
          outPath,
        ]
      : [
          "-y",
          "-loglevel",
          "error",
          "-f",
          "image2pipe",
          "-vcodec",
          "mjpeg",
          "-framerate",
          String(fps),
          "-i",
          "pipe:0",
          "-c:v",
          "libx264",
          "-preset",
          "veryfast",
          "-crf",
          "21",
          "-pix_fmt",
          "yuv420p",
          "-movflags",
          "+faststart",
          "-r",
          String(fps),
          outPath,
        ];

  const ffmpegProc = spawn("ffmpeg", ffmpegArgs, {
    cwd: REPO_ROOT,
    stdio: ["pipe", "ignore", "pipe"],
  });

  let ffmpegStderr = "";
  ffmpegProc.stderr.on("data", (chunk) => {
    ffmpegStderr += chunk.toString("utf8");
  });

  const token = randomBytes(16).toString("hex");
  let latestFrame = null;
  let receivedFrames = 0;
  let emittedFrames = 0;
  let startedAtMs = null;
  let backpressured = false;
  let stopped = false;
  let ffmpegDone = false;
  let ffmpegError = null;
  let ticker = null;

  // Always resolve (never reject) so an early ffmpeg failure cannot trigger an unhandled rejection.
  const ffmpegExit = new Promise((resolveExit) => {
    const settle = (err) => {
      if (ffmpegDone) return;
      ffmpegDone = true;
      if (err && !ffmpegError) ffmpegError = err;
      if (ticker) {
        clearInterval(ticker);
        ticker = null;
      }
      if (ffmpegError && !stopped && onError) {
        onError(ffmpegError);
      }
      resolveExit(ffmpegError);
    };
    ffmpegProc.once("error", (err) => {
      settle(new Error(`ffmpeg failed to start: ${err.message}`, { cause: err }));
    });
    ffmpegProc.once("close", (code) => {
      if (code === 0) settle(null);
      else settle(new Error(`ffmpeg exited with code ${code}: ${ffmpegStderr.trim()}`));
    });
  });

  // Prevent unhandled EPIPE if ffmpeg exits early.
  ffmpegProc.stdin.on("error", () => {});

  ffmpegProc.stdin.on("drain", () => {
    backpressured = false;
  });

  const writeLatestFrame = () => {
    if (stopped || ffmpegDone || !latestFrame || backpressured || ffmpegProc.stdin.destroyed) {
      return;
    }
    const ok = ffmpegProc.stdin.write(latestFrame);
    emittedFrames += 1;
    if (!ok) backpressured = true;
  };

  const pumpClock = () => {
    if (stopped || ffmpegDone || !latestFrame || startedAtMs === null) return;
    const targetFrames = Math.max(1, Math.floor(((Date.now() - startedAtMs) * fps) / 1000) + 1);
    const toEmit = Math.min(targetFrames - emittedFrames, fps);
    for (let i = 0; i < toEmit; i += 1) {
      if (backpressured || ffmpegDone) break;
      writeLatestFrame();
    }
  };

  const intervalMs = Math.max(10, Math.floor(1000 / fps / 2));
  ticker = setInterval(pumpClock, intervalMs);

  const server = http.createServer((req, res) => {
    if (req.method !== "POST" || req.url !== "/frame" || req.headers["x-verify-token"] !== token) {
      res.statusCode = 403;
      res.end();
      return;
    }
    if (stopped || ffmpegDone) {
      req.resume();
      res.statusCode = 503;
      res.end("encoder stopped");
      return;
    }
    const chunks = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => {
      if (chunks.length > 0 && !stopped && !ffmpegDone) {
        latestFrame = Buffer.concat(chunks);
        receivedFrames += 1;
        if (startedAtMs === null) {
          startedAtMs = Date.now();
          writeLatestFrame();
        }
      }
      res.statusCode = 200;
      res.end("ok");
    });
  });

  try {
    await new Promise((resolveListen, rejectListen) => {
      server.once("error", rejectListen);
      server.listen(0, "127.0.0.1", resolveListen);
    });
  } catch (error) {
    stopped = true;
    if (ticker) {
      clearInterval(ticker);
      ticker = null;
    }
    if (!ffmpegDone) {
      ffmpegProc.stdin.destroy();
      ffmpegProc.kill("SIGTERM");
    }
    await ffmpegExit;
    throw error;
  }
  const address = server.address();
  const url = `http://127.0.0.1:${address.port}/frame`;

  const stop = async ({ abort = false } = {}) => {
    if (stopped) {
      if (!abort && ffmpegError) throw ffmpegError;
      return { receivedFrames, emittedFrames };
    }
    if (!abort && !ffmpegDone) pumpClock();
    stopped = true;
    if (ticker) {
      clearInterval(ticker);
      ticker = null;
    }
    await new Promise((resolveClose) => {
      server.close(() => {
        resolveClose();
      });
    });
    if (abort) {
      if (!ffmpegDone) {
        ffmpegProc.stdin.destroy();
        ffmpegProc.kill("SIGTERM");
      }
      await ffmpegExit;
    } else {
      if (!ffmpegDone && !ffmpegProc.stdin.destroyed) {
        ffmpegProc.stdin.end();
      }
      const exitErr = await ffmpegExit;
      if (exitErr) throw exitErr;
    }
    return { receivedFrames, emittedFrames };
  };

  return { url, token, stop, getError: () => ffmpegError };
}

async function cmdRecord(args) {
  const runId = extractOption(args, "--run-id");
  const fpsStr = extractOption(args, "--fps");
  const formatOpt = extractOption(args, "--format");
  const noCursor = extractFlag(args, "--no-cursor");
  const explicitCursor = extractFlag(args, "--cursor");
  const contactSheet = extractFlag(args, "--contact-sheet");
  const state = loadState(runId);
  const stateDir = stateDirFor(state.runId);
  const sub = args[0];

  if (sub === "start" || sub === "restart") {
    await requireFfmpeg();
    if (sub === "restart" && state.activeRecording) {
      await runPlaywrightCli(state.browserSession, stateDir, ["video-stop"], { allowFail: true });
      rmSync(state.activeRecording.tmpWebmPath, { force: true });
    }
    const name = args[1];
    const { outPath, format } = resolveVideoPath(state.evidenceDir, name, formatOpt);
    const fps =
      fpsStr === undefined ? 30 : parsePositiveIntOption(fpsStr, "--fps", { min: 1, max: 60 });
    const vp = state.viewport ?? { width: 1440, height: 900 };
    const tmpWebmPath = join(stateDir, `recording-${randomBytes(4).toString("hex")}.webm`);
    const cmdArgs = ["video-start", tmpWebmPath, `--fps=${fps}`, `--size=${vp.width}x${vp.height}`];
    if (explicitCursor || !noCursor) cmdArgs.push("--cursor");
    await runPlaywrightCli(state.browserSession, stateDir, cmdArgs);
    state.activeRecording = {
      tmpWebmPath,
      outPath,
      format,
      fps,
      contactSheet,
    };
    saveState(state);
    console.log(outPath);
    return;
  }

  if (sub === "stop") {
    const active = state.activeRecording;
    await runPlaywrightCli(state.browserSession, stateDir, ["video-stop"], {
      allowFail: !active,
    });
    if (!active) return;

    try {
      if (!existsSync(active.tmpWebmPath)) {
        fail(`Expected recorded video at ${active.tmpWebmPath}, but file was not written.`);
      }
      if (active.format === "mp4") {
        await execFileAsync(
          "ffmpeg",
          [
            "-y",
            "-loglevel",
            "error",
            "-i",
            active.tmpWebmPath,
            "-c:v",
            "libx264",
            "-preset",
            "veryfast",
            "-crf",
            "21",
            "-pix_fmt",
            "yuv420p",
            "-movflags",
            "+faststart",
            active.outPath,
          ],
          { cwd: REPO_ROOT, timeout: 60_000 },
        );
      } else {
        copyFileSync(active.tmpWebmPath, active.outPath);
      }
      if (active.contactSheet) {
        const sheetPath = active.outPath.replace(/\.(mp4|webm)$/i, ".contact-sheet.png");
        await generateContactSheet(active.outPath, sheetPath);
      }
      console.log(active.outPath);
    } finally {
      rmSync(active.tmpWebmPath, { force: true });
      delete state.activeRecording;
      saveState(state);
    }
    return;
  }

  fail(
    "Usage: verify-web.mjs record [--run-id <id>] start|restart <name> [--fps <n>] [--cursor | --no-cursor] [--contact-sheet] [--format mp4|webm] | stop",
  );
}

async function cmdReplay(args) {
  const runId = extractOption(args, "--run-id");
  const recordName = extractOption(args, "--record");
  const paceStr = extractOption(args, "--pace");
  const endPauseStr = extractOption(args, "--end-pause");
  const fpsStr = extractOption(args, "--fps");
  const formatOpt = extractOption(args, "--format");
  const noCursor = extractFlag(args, "--no-cursor");
  const noContactSheet = extractFlag(args, "--no-contact-sheet");
  const state = loadState(runId);
  const stateDir = stateDirFor(state.runId);

  const scriptArg = args[0];
  const steps = loadReplaySteps(scriptArg);
  const startedAt = Date.now();

  if (!recordName) {
    let source;
    try {
      source = buildStepRunnerSource(steps, { recorded: false });
    } catch (error) {
      fail(error.message);
    }
    try {
      await runCode(state.browserSession, stateDir, source, { timeout: 180_000 });
    } catch (error) {
      fail(error.message);
    }
    console.log(
      JSON.stringify(
        {
          mode: "dry-run",
          steps: steps.length,
          durationMs: Date.now() - startedAt,
        },
        null,
        2,
      ),
    );
    return;
  }

  await requireFfmpeg();
  const paceMs = paceStr === undefined ? 450 : parsePositiveIntOption(paceStr, "--pace");
  const endPauseMs =
    endPauseStr === undefined ? 900 : parsePositiveIntOption(endPauseStr, "--end-pause");
  const fps =
    fpsStr === undefined ? 30 : parsePositiveIntOption(fpsStr, "--fps", { min: 1, max: 60 });
  const { outPath, format } = resolveVideoPath(state.evidenceDir, recordName, formatOpt);
  const contactSheetPath = outPath.replace(/\.(mp4|webm)$/i, ".contact-sheet.png");
  const viewport = state.viewport ?? { width: 1440, height: 900 };

  const replayAbort = new AbortController();
  const pipe = await startScreencastPipe({
    outPath,
    format,
    fps,
    onError: () => {
      replayAbort.abort();
    },
  });
  let source;
  try {
    source = buildStepRunnerSource(steps, {
      recorded: true,
      frameSinkUrl: pipe.url,
      frameSinkToken: pipe.token,
      viewport,
      fps,
      showCursor: !noCursor,
      paceMs,
      endPauseMs,
    });
  } catch (error) {
    await pipe.stop({ abort: true });
    rmSync(outPath, { force: true });
    fail(error.message);
  }

  let runError = null;
  let pipeStats = { receivedFrames: 0, emittedFrames: 0 };
  try {
    if (pipe.getError()) {
      runError = pipe.getError();
    } else {
      await runCode(state.browserSession, stateDir, source, {
        timeout: 240_000,
        signal: replayAbort.signal,
      });
    }
  } catch (error) {
    runError = pipe.getError() ?? error;
  }

  if (replayAbort.signal.aborted) {
    await runCode(
      state.browserSession,
      stateDir,
      "async (page) => { await page.screencast.hideActions().catch(() => {}); await page.screencast.stop().catch(() => {}); }",
      { timeout: 5000 },
    ).catch(() => {});
  }

  try {
    pipeStats = await pipe.stop({ abort: Boolean(runError || pipe.getError()) });
  } catch (error) {
    if (!runError) runError = error;
  }

  if (!runError && pipe.getError()) {
    runError = pipe.getError();
  }

  if (runError) {
    rmSync(outPath, { force: true });
    rmSync(contactSheetPath, { force: true });
    fail(runError.message);
  }

  if (!noContactSheet && existsSync(outPath)) {
    await generateContactSheet(outPath, contactSheetPath);
  }

  const videoBytes = existsSync(outPath) ? statSync(outPath).size : 0;
  const hasContactSheet = !noContactSheet && existsSync(contactSheetPath);
  console.log(
    JSON.stringify(
      {
        mode: "recorded",
        steps: steps.length,
        paceMs,
        endPauseMs,
        fps,
        receivedFrames: pipeStats.receivedFrames,
        emittedFrames: pipeStats.emittedFrames,
        durationMs: Date.now() - startedAt,
        videoPath: outPath,
        videoBytes,
        contactSheetPath: hasContactSheet ? contactSheetPath : null,
      },
      null,
      2,
    ),
  );
}

async function cmdMcpToken(args) {
  const runId = extractOption(args, "--run-id");
  const state = loadState(runId);
  const stateDir = stateDirFor(state.runId);
  if (state.mode !== "signed-in") {
    fail("mcp-token requires a signed-in verification run.");
  }
  const token = await browserEval(
    state.browserSession,
    stateDir,
    `(async () => window.Clerk?.session ? await window.Clerk.session.getToken() : null)()`,
  );
  if (typeof token === "string" && token.length > 0) {
    process.stdout.write(`${token}\n`);
    return;
  }
  fail("Could not obtain a Clerk session token from the active browser tab.");
}

function listFilesRecursive(dir) {
  if (!existsSync(dir)) return [];
  const entries = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) entries.push(...listFilesRecursive(full));
    else entries.push({ path: full, bytes: st.size });
  }
  return entries.sort((a, b) => a.path.localeCompare(b.path));
}

async function cmdEvidence(args) {
  const runId = extractOption(args, "--run-id");
  const state = loadState(runId);
  const files = listFilesRecursive(state.evidenceDir);
  console.log(
    JSON.stringify({ runId: state.runId, evidenceDir: state.evidenceDir, files }, null, 2),
  );
}

async function cmdCleanup(args) {
  const runId = extractOption(args, "--run-id");
  const allVerifySessions = extractFlag(args, "--all-verify-sessions");
  const state = loadState(runId);
  const stateDir = stateDirFor(state.runId);

  if (state.activeRecording) {
    await runPlaywrightCli(state.browserSession, stateDir, ["video-stop"], { allowFail: true });
  }

  const deletedSessions = [];
  if (!state.local && state.mode === "signed-in" && isPidAlive(state.pid)) {
    try {
      const current = await listSessionsInBrowser(state.browserSession, stateDir);
      const baseline = new Set(state.baselineSessionIds ?? []);
      const toDelete = current.sessions.filter((s) => allVerifySessions || !baseline.has(s.id));
      for (const session of toDelete) {
        const ok = await browserEval(
          state.browserSession,
          stateDir,
          `(async () => {
            const res = await fetch(${JSON.stringify(`/api/sessions/${session.id}`)}, {
              method: "DELETE",
              credentials: "same-origin",
            });
            return res.ok;
          })()`,
        );
        if (ok) deletedSessions.push(session);
      }
    } catch (error) {
      console.error(`verify-web cleanup warning (session delete): ${error.message}`);
    }
  }

  await runPlaywrightCli(state.browserSession, stateDir, ["close"], { allowFail: true });
  await killProcessGroup(state.pid);
  if (state.temporaryWorktree) removeWorktree(REPO_ROOT, state.worktree, state.runId);

  rmSync(stateDir, { recursive: true, force: true });
  if (existsSync(LATEST_POINTER) && readFileSync(LATEST_POINTER, "utf8").trim() === state.runId) {
    rmSync(LATEST_POINTER, { force: true });
  }

  const evidenceFiles = listFilesRecursive(state.evidenceDir);
  console.log(
    JSON.stringify(
      {
        cleanedRunId: state.runId,
        deletedSessions,
        evidenceDir: state.evidenceDir,
        evidenceFiles,
      },
      null,
      2,
    ),
  );
}

const [, , command, ...rest] = process.argv;
switch (command) {
  case "launch":
    await cmdLaunch(rest);
    break;
  case "doctor":
    await cmdDoctor(rest);
    break;
  case "browser":
    await cmdBrowser(rest);
    break;
  case "screenshot":
    await cmdScreenshot(rest);
    break;
  case "snapshot":
    await cmdSnapshot(rest);
    break;
  case "record":
    await cmdRecord(rest);
    break;
  case "replay":
    await cmdReplay(rest);
    break;
  case "mcp-token":
    await cmdMcpToken(rest);
    break;
  case "evidence":
    await cmdEvidence(rest);
    break;
  case "cleanup":
    await cmdCleanup(rest);
    break;
  case "-h":
  case "--help":
  case undefined:
    usage();
    break;
  default:
    fail(`Unknown command: ${command}`);
}
