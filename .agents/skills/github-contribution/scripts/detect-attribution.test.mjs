import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import {
  detectAttribution,
  detectPlatform,
  isVagueModelFamily,
  normalizeModelName,
} from "./detect-attribution.mjs";

const scriptPath = fileURLToPath(new URL("./detect-attribution.mjs", import.meta.url));

async function withTempDir(fn) {
  const dir = mkdtempSync(join(tmpdir(), "gb-attribution-"));
  try {
    return await fn(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test("normalizeModelName formats exact slugs and strips provider, date, context, and effort suffixes", () => {
  assert.equal(normalizeModelName("gpt-6.2-sol"), "GPT-6.2 Sol");
  assert.equal(normalizeModelName("gpt-6.3-astra"), "GPT-6.3 Astra");
  assert.equal(normalizeModelName("vercel/openai/gpt-6-luna"), "GPT-6 Luna");
  assert.equal(normalizeModelName("gpt-5.4-codex"), "GPT-5.4 Codex");
  assert.equal(normalizeModelName("gpt-5.1-codex-max"), "GPT-5.1 Codex Max");
  assert.equal(normalizeModelName("o4-mini"), "o4-mini");
  assert.equal(normalizeModelName("claude-opus-5-5"), "Claude Opus 5.5");
  assert.equal(normalizeModelName("claude-opus-5-5-20261101"), "Claude Opus 5.5");
  assert.equal(normalizeModelName("claude-opus-5-5[1m]"), "Claude Opus 5.5");
  assert.equal(normalizeModelName("anthropic/claude-sonnet-4.6"), "Claude Sonnet 4.6");
  assert.equal(normalizeModelName("claude-3-7-sonnet-20250219"), "Claude 3.7 Sonnet");
  assert.equal(normalizeModelName("gemini-4-neon"), "Gemini 4 Neon");
  assert.equal(normalizeModelName("gemini-4-neon-high"), "Gemini 4 Neon");
  assert.equal(normalizeModelName("Gemini 4 Neon (High)"), "Gemini 4 Neon");
  assert.equal(normalizeModelName("google/gemini-2.5-pro"), "Gemini 2.5 Pro");
});

test("isVagueModelFamily rejects bare model families and accepts exact versions and tiers", () => {
  for (const vague of [
    "",
    "GPT-6",
    "gpt-6",
    "GPT-5",
    "Claude",
    "Claude Opus",
    "Claude 5",
    "Gemini",
    "Gemini 4",
    "Gemini Pro",
    "Codex",
    "OpenAI",
  ]) {
    assert.equal(isVagueModelFamily(vague), true, `expected "${vague}" to be rejected as vague`);
  }

  for (const exact of [
    "GPT-6.2 Sol",
    "GPT-6.3 Astra",
    "GPT-6 Luna",
    "GPT-5.4",
    "GPT-5.4 Codex",
    "o4-mini",
    "Claude Opus 5.5",
    "Claude 3.7 Sonnet",
    "Gemini 4 Neon",
    "Gemini 2.5 Pro",
  ]) {
    assert.equal(isVagueModelFamily(exact), false, `expected "${exact}" to be accepted as exact`);
  }
});

test("detectAttribution reads nested Codex YYYY/MM/DD rollout logs and uses the latest turn_context model", async () => {
  await withTempDir(async (dir) => {
    const threadId = "01a27538-519c-70b1-b0af-ed23a832fd6f";
    const dayDir = join(dir, "sessions", "2026", "12", "14");
    mkdirSync(dayDir, { recursive: true });
    writeFileSync(
      join(dayDir, `rollout-2026-12-14T10-42-34-${threadId}.jsonl`),
      [
        JSON.stringify({
          type: "session_meta",
          payload: { id: threadId, originator: "T3 Code", source: "vscode" },
        }),
        JSON.stringify({ type: "turn_context", payload: { model: "gpt-6.2-sol" } }),
        JSON.stringify({ type: "turn_context", payload: { model: "gpt-6.3-astra" } }),
      ].join("\n"),
    );

    // Even if the agent passes vague "GPT-6", the exact Codex thread model wins.
    const result = await detectAttribution({
      env: { CODEX_HOME: dir, CODEX_THREAD_ID: threadId },
      modelOverride: "GPT-6",
    });

    assert.equal(result.status, "ok");
    assert.equal(result.model, "GPT-6.3 Astra");
    assert.equal(result.platform, "Codex in T3 Code");
    assert.equal(result.modelSource, "codex-rollout");
    assert.equal(result.line, "> Written with **GPT-6.3 Astra** via **Codex in T3 Code**");
    assert.equal(result.warnings.length, 1);
  });
});

test("detectAttribution falls back to Codex state SQLite when rollout JSONL is absent", async () => {
  await withTempDir(async (dir) => {
    const threadId = "01a27538-0000-7000-8000-000000000001";
    const db = new DatabaseSync(join(dir, "state_5.sqlite"));
    db.exec(`
      CREATE TABLE threads (
        id TEXT PRIMARY KEY,
        model TEXT,
        originator TEXT,
        source TEXT,
        rollout_path TEXT
      );
    `);
    db.prepare(
      "INSERT INTO threads (id, model, originator, source, rollout_path) VALUES (?, ?, ?, ?, ?)",
    ).run(threadId, "gpt-6.2-sol", "codex_vscode", "vscode", join(dir, "missing.jsonl"));
    db.close();

    const result = await detectAttribution({
      env: { CODEX_HOME: dir, CODEX_THREAD_ID: threadId },
    });

    assert.equal(result.status, "ok");
    assert.equal(result.model, "GPT-6.2 Sol");
    assert.equal(result.platform, "Codex in VS Code");
    assert.equal(result.modelSource, "codex-sqlite");
    assert.equal(result.line, "> Written with **GPT-6.2 Sol** via **Codex in VS Code**");
  });
});

test("detectPlatform resolves harnesses and host apps across T3 Code, VS Code, Cursor, GitHub Actions, Pi, OpenCode, and Antigravity", () => {
  // Inherited CLAUDE_AGENT_SDK_VERSION must not override Antigravity in T3 Code.
  assert.deepEqual(
    detectPlatform({
      env: {
        ANTIGRAVITY_AGENT: "1",
        CLAUDE_AGENT_SDK_VERSION: "0.1.0",
        T3CODE_THREAD_ID: "t3-123",
      },
    }),
    { harness: "Antigravity", host: "T3 Code", platform: "Antigravity in T3 Code" },
  );

  assert.deepEqual(
    detectPlatform({
      env: { CLAUDECODE: "1", CLAUDE_CODE_ENTRYPOINT: "claude-vscode" },
    }),
    { harness: "Claude Code", host: "VS Code", platform: "Claude Code in VS Code" },
  );

  assert.deepEqual(
    detectPlatform({
      env: { OPENCODE: "1", GITHUB_ACTIONS: "true" },
    }),
    { harness: "OpenCode", host: "GitHub Actions", platform: "OpenCode in GitHub Actions" },
  );

  assert.deepEqual(
    detectPlatform({
      env: { TERM_PROGRAM: "vscode" },
      harnessOverride: "pi",
    }),
    { harness: "Pi", host: "VS Code", platform: "Pi in VS Code" },
  );

  assert.deepEqual(
    detectPlatform({
      env: {},
      harnessOverride: "pi",
    }),
    { harness: "Pi", host: null, platform: "Pi" },
  );

  assert.deepEqual(
    detectPlatform({
      env: { CODEX_THREAD_ID: "t-1" },
      codexMeta: { originator: "Codex Desktop", source: "vscode" },
    }),
    { harness: "Codex", host: "Codex app", platform: "Codex app" },
  );

  assert.deepEqual(
    detectPlatform({
      env: { CODEX_THREAD_ID: "t-2" },
      codexMeta: { originator: "codex_cli_rs", source: "cli" },
    }),
    { harness: "Codex", host: null, platform: "Codex" },
  );

  assert.deepEqual(
    detectPlatform({
      env: { CODEX_THREAD_ID: "t-3", TERM_PROGRAM: "vscode", CURSOR_TRACE_ID: "abc" },
      codexMeta: { originator: "codex_vscode", source: "vscode" },
    }),
    { harness: "Codex", host: "Cursor", platform: "Codex in Cursor" },
  );
});

test("CLI exits with code 2 when model is missing or only a vague family like GPT-6", () => {
  const run = spawnSync(process.execPath, [scriptPath, "--model", "GPT-6", "--harness", "Codex"], {
    env: { PATH: process.env.PATH ?? "" },
    encoding: "utf8",
  });

  assert.equal(run.status, 2);
  assert.equal(run.stdout.trim(), "");
  assert.match(run.stderr, /Rejected vague model family "GPT-6"/);
  assert.match(run.stderr, /Detected platform: Codex/);
});

test("CLI exits with code 0 and prints the formatted blockquote when model and platform are exact", () => {
  const run = spawnSync(
    process.execPath,
    [scriptPath, "--model", "claude-opus-5-5", "--harness", "claude", "--host", "vs code"],
    {
      env: { PATH: process.env.PATH ?? "" },
      encoding: "utf8",
    },
  );

  assert.equal(run.status, 0);
  assert.equal(
    run.stdout.trim(),
    "> Written with **Claude Opus 5.5** via **Claude Code in VS Code**",
  );
});
