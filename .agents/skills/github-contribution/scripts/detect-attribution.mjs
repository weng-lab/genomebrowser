#!/usr/bin/env node
/**
 * Detects the exact AI model and platform stack (agent harness + host app) for
 * GitHub attribution lines in `.agents/skills/github-contribution/SKILL.md`.
 *
 * Usage:
 *   node .agents/skills/github-contribution/scripts/detect-attribution.mjs
 *   node .agents/skills/github-contribution/scripts/detect-attribution.mjs --model gemini-4-neon
 *   node .agents/skills/github-contribution/scripts/detect-attribution.mjs --model claude-opus-5-5 --harness "Claude Code"
 *   node .agents/skills/github-contribution/scripts/detect-attribution.mjs --json
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const CANONICAL_HARNESSES = new Map([
  ["codex", "Codex"],
  ["codex cli", "Codex"],
  ["claude", "Claude Code"],
  ["claude code", "Claude Code"],
  ["claude-code", "Claude Code"],
  ["agy", "Antigravity"],
  ["antigravity", "Antigravity"],
  ["opencode", "OpenCode"],
  ["open code", "OpenCode"],
  ["pi", "Pi"],
  ["cursor", "Cursor"],
]);

const CANONICAL_HOSTS = new Map([
  ["t3", "T3 Code"],
  ["t3 code", "T3 Code"],
  ["t3code", "T3 Code"],
  ["vscode", "VS Code"],
  ["vs code", "VS Code"],
  ["visual studio code", "VS Code"],
  ["cursor", "Cursor"],
  ["windsurf", "Windsurf"],
  ["zed", "Zed"],
  ["codex app", "Codex app"],
  ["codex desktop", "Codex app"],
  ["antigravity", "Antigravity"],
  ["antigravity ide", "Antigravity IDE"],
  ["github actions", "GitHub Actions"],
  ["terminal", ""],
  ["cli", ""],
]);

const UPPERCASE_WORDS = new Set(["gpt", "o1", "o3", "o4", "oss", "ai", "glm", "r1", "v3", "v4"]);
const LOWERCASE_MODELS = new Set(["o1", "o3", "o4"]);

const VAGUE_MODEL_PATTERNS = [
  /^(?:unknown|none|null|n\/a|ai|llm|agent|model|assistant)$/i,
  /^(?:openai|anthropic|google|codex|chatgpt)$/i,
  /^gpt(?:[\s-]*\d+)?$/i,
  /^claude(?:[\s-]*\d+(?:\.\d+)?)?$/i,
  /^claude[\s-]+(?:opus|sonnet|haiku)$/i,
  /^gemini(?:[\s-]*\d+(?:\.\d+)?)?$/i,
  /^gemini[\s-]+(?:pro|flash|ultra|nano|neon)$/i,
  /^(?:deepseek|qwen|llama|grok|kimi|mistral)$/i,
];

function stripEffortAndDate(raw) {
  let value = raw.trim();
  // Strip provider routing prefixes like "vercel/openai/" or "anthropic/"
  if (value.includes("/")) {
    value = value.slice(value.lastIndexOf("/") + 1);
  }
  // Strip context-window tags like "[1m]" or "[200k]"
  value = value.replace(/\s*\[\d+[km]\]\s*$/i, "");
  // Strip parenthesized effort/reasoning qualifiers like "(high)", "(max)", "(thinking)"
  value = value.replace(/\s*\((?:minimal|low|medium|high|xhigh|max|thinking|reasoning)\)\s*$/i, "");
  // Strip trailing effort levels like "-high", "-xhigh", " high" (preserve "codex-max" model variant)
  value = value.replace(/(?:[-_\s]+)(?:minimal|low|medium|high|xhigh)$/i, "");
  // Strip trailing date snapshot tags like "-20261101" or "-2026-11-01"
  value = value.replace(/(?:[-_])(?:20\d{2}-?\d{2}-?\d{2})$/, "");
  return value.trim();
}

function titleToken(token) {
  const lower = token.toLowerCase();
  if (LOWERCASE_MODELS.has(lower)) return lower;
  if (UPPERCASE_WORDS.has(lower)) return lower.toUpperCase();
  if (/^\d+(?:\.\d+)*$/.test(token)) return token;
  if (/^[a-z]\d+[a-z]?$/i.test(token)) return token;
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}

/**
 * Converts a model slug or display name into a clean human-readable name.
 * Strips provider prefixes, date snapshots, and thinking/effort tiers.
 */
export function normalizeModelName(raw) {
  if (typeof raw !== "string") return null;
  const cleaned = stripEffortAndDate(raw);
  if (!cleaned) return null;

  // OpenAI GPT family: gpt-6.2-sol, gpt-6-luna, gpt-5.4-codex, gpt-4o-mini, GPT-6.2 Sol
  const gptMatch = cleaned.match(/^gpt[\s_-]*(\d+(?:\.\d+)?[a-z]?)(?:[\s_-]+(.+))?$/i);
  if (gptMatch) {
    const version = gptMatch[1];
    const rest = gptMatch[2]
      ? gptMatch[2]
          .split(/[\s_-]+/)
          .filter(Boolean)
          .map(titleToken)
          .join(" ")
      : "";
    return rest ? `GPT-${version} ${rest}` : `GPT-${version}`;
  }

  // OpenAI reasoning o-series: o3, o3-mini, o3-pro, o4-mini
  const oSeriesMatch = cleaned.match(/^(o\d+)(?:[\s_-]+(.+))?$/i);
  if (oSeriesMatch) {
    const base = oSeriesMatch[1].toLowerCase();
    const rest = oSeriesMatch[2]
      ? oSeriesMatch[2]
          .split(/[\s_-]+/)
          .filter(Boolean)
          .map((part) => part.toLowerCase())
          .join("-")
      : "";
    return rest ? `${base}-${rest}` : base;
  }

  // Claude family:
  // - claude-opus-5-5 / claude-opus-5.5 -> Claude Opus 5.5
  // - claude-3-7-sonnet / claude-3.5-sonnet -> Claude 3.7 Sonnet
  const claudeTierFirst = cleaned.match(
    /^claude[\s_-]+(opus|sonnet|haiku)[\s_-]+(\d+)(?:[._-](\d+))?(?:[\s_-]+(.+))?$/i,
  );
  if (claudeTierFirst) {
    const tier = titleToken(claudeTierFirst[1]);
    const version = claudeTierFirst[3]
      ? `${claudeTierFirst[2]}.${claudeTierFirst[3]}`
      : claudeTierFirst[2];
    const extra = claudeTierFirst[4]
      ? claudeTierFirst[4]
          .split(/[\s_-]+/)
          .filter(Boolean)
          .map(titleToken)
          .join(" ")
      : "";
    return extra ? `Claude ${tier} ${version} ${extra}` : `Claude ${tier} ${version}`;
  }

  const claudeVersionFirst = cleaned.match(
    /^claude[\s_-]+(\d+)(?:[._-](\d+))?[\s_-]+(opus|sonnet|haiku)(?:[\s_-]+(.+))?$/i,
  );
  if (claudeVersionFirst) {
    const version = claudeVersionFirst[2]
      ? `${claudeVersionFirst[1]}.${claudeVersionFirst[2]}`
      : claudeVersionFirst[1];
    const tier = titleToken(claudeVersionFirst[3]);
    const extra = claudeVersionFirst[4]
      ? claudeVersionFirst[4]
          .split(/[\s_-]+/)
          .filter(Boolean)
          .map(titleToken)
          .join(" ")
      : "";
    return extra ? `Claude ${version} ${tier} ${extra}` : `Claude ${version} ${tier}`;
  }

  // Gemini family: gemini-4-neon, gemini-2.5-pro, gemini-2.5-flash-lite
  const geminiMatch = cleaned.match(/^gemini[\s_-]+(\d+(?:\.\d+)?)(?:[\s_-]+(.+))?$/i);
  if (geminiMatch) {
    const version = geminiMatch[1];
    const rest = geminiMatch[2]
      ? geminiMatch[2]
          .split(/[\s_-]+/)
          .filter(Boolean)
          .map(titleToken)
          .join(" ")
      : "";
    return rest ? `Gemini ${version} ${rest}` : `Gemini ${version}`;
  }

  // If it already contains spaces (human-readable), collapse whitespace cleanly.
  if (/\s/.test(cleaned)) {
    return cleaned.replace(/\s+/g, " ");
  }

  // Generic hyphen/underscore slug fallback.
  return cleaned.split(/[_-]+/).filter(Boolean).map(titleToken).join(" ");
}

/**
 * Reports whether a model string is only a vague family name (such as "GPT-6",
 * "Claude Opus", or "Gemini 4") rather than an exact model version and variant/tier.
 */
export function isVagueModelFamily(model) {
  if (typeof model !== "string") return true;
  const trimmed = model.trim();
  if (!trimmed) return true;
  return VAGUE_MODEL_PATTERNS.some((pattern) => pattern.test(trimmed));
}

function canonicalizeHarness(value) {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  return CANONICAL_HARNESSES.get(trimmed.toLowerCase()) ?? trimmed;
}

function canonicalizeHost(value) {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const mapped = CANONICAL_HOSTS.get(trimmed.toLowerCase());
  if (mapped !== undefined) return mapped || null;
  return trimmed;
}

function findRolloutFiles(rootDir, threadId, maxDepth = 4) {
  if (!existsSync(rootDir)) return [];
  const matches = [];
  const suffix = `-${threadId}.jsonl`;

  function walk(dir, depth) {
    if (depth > maxDepth) return;
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const fullPath = join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(fullPath, depth + 1);
      } else if (entry.isFile() && entry.name.endsWith(suffix)) {
        matches.push(fullPath);
      }
    }
  }

  walk(rootDir, 0);
  matches.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  return matches;
}

function parseCodexRollout(filePath) {
  let content;
  try {
    content = readFileSync(filePath, "utf8");
  } catch {
    return null;
  }

  let model = null;
  let originator = null;
  let source = null;

  for (const line of content.split("\n")) {
    if (!line.trim()) continue;
    let entry;
    try {
      entry = JSON.parse(line);
    } catch {
      continue;
    }
    const payload = entry?.payload;
    if (!payload || typeof payload !== "object") continue;
    if (entry.type === "session_meta") {
      if (typeof payload.originator === "string" && payload.originator.trim()) {
        originator = payload.originator.trim();
      }
      if (typeof payload.source === "string" && payload.source.trim()) {
        source = payload.source.trim();
      }
    } else if (entry.type === "turn_context") {
      if (typeof payload.model === "string" && payload.model.trim()) {
        model = payload.model.trim();
      }
    }
  }

  return { model, originator, source, rolloutPath: filePath };
}

async function readCodexStateSqlite(codexHome, threadId) {
  let entries;
  try {
    entries = readdirSync(codexHome);
  } catch {
    return null;
  }

  const dbFiles = entries
    .filter((name) => /^state_\d+\.sqlite$/.test(name))
    .sort((a, b) => {
      const numA = Number(a.match(/\d+/)?.[0] ?? 0);
      const numB = Number(b.match(/\d+/)?.[0] ?? 0);
      return numB - numA;
    });

  if (dbFiles.length === 0) return null;

  let DatabaseSync;
  try {
    ({ DatabaseSync } = await import("node:sqlite"));
  } catch {
    return null;
  }

  for (const dbName of dbFiles) {
    const dbPath = join(codexHome, dbName);
    let db;
    try {
      db = new DatabaseSync(dbPath, { readOnly: true });
      const row = db
        .prepare("SELECT model, originator, source, rollout_path FROM threads WHERE id = ?")
        .get(threadId);
      if (row) {
        return {
          model: typeof row.model === "string" && row.model.trim() ? row.model.trim() : null,
          originator:
            typeof row.originator === "string" && row.originator.trim()
              ? row.originator.trim()
              : null,
          source: typeof row.source === "string" && row.source.trim() ? row.source.trim() : null,
          rolloutPath:
            typeof row.rollout_path === "string" && row.rollout_path.trim()
              ? row.rollout_path.trim()
              : null,
          dbPath,
        };
      }
    } catch {
      // Ignore locked/unreadable DB and continue fallback chain.
    } finally {
      try {
        db?.close();
      } catch {
        // Ignore close error.
      }
    }
  }

  return null;
}

/**
 * Reads exact model and host originator for the active Codex thread without
 * inspecting other threads or falling back to `config.toml`.
 */
export async function readCodexThreadMetadata({ env = process.env, homeDir = homedir() } = {}) {
  const threadId = env.CODEX_THREAD_ID?.trim();
  if (!threadId) return null;

  const codexHome = env.CODEX_HOME?.trim() || join(homeDir, ".codex");
  const rolloutCandidates = [
    ...findRolloutFiles(join(codexHome, "sessions"), threadId),
    ...findRolloutFiles(join(codexHome, "archived_sessions"), threadId, 2),
  ];

  let parsed = null;
  if (rolloutCandidates.length > 0) {
    parsed = parseCodexRollout(rolloutCandidates[rolloutCandidates.length - 1]);
  }

  if (parsed?.model) {
    return {
      ...parsed,
      modelSource: "codex-rollout",
    };
  }

  const sqliteRow = await readCodexStateSqlite(codexHome, threadId);
  if (sqliteRow) {
    if (!parsed && sqliteRow.rolloutPath && existsSync(sqliteRow.rolloutPath)) {
      const fromPath = parseCodexRollout(sqliteRow.rolloutPath);
      if (fromPath?.model) {
        return {
          ...fromPath,
          originator: fromPath.originator ?? sqliteRow.originator,
          source: fromPath.source ?? sqliteRow.source,
          modelSource: "codex-rollout",
        };
      }
    }
    if (sqliteRow.model || sqliteRow.originator || sqliteRow.source) {
      return {
        model: sqliteRow.model ?? parsed?.model ?? null,
        originator: parsed?.originator ?? sqliteRow.originator,
        source: parsed?.source ?? sqliteRow.source,
        rolloutPath: sqliteRow.rolloutPath ?? parsed?.rolloutPath ?? null,
        modelSource: sqliteRow.model ? "codex-sqlite" : null,
      };
    }
  }

  return parsed ? { ...parsed, modelSource: null } : null;
}

function hostFromCodexMeta(codexMeta) {
  if (!codexMeta) return null;
  const orig = codexMeta.originator?.trim() ?? "";
  const source = codexMeta.source?.trim() ?? "";

  if (orig) {
    if (/^t3\s*code$/i.test(orig)) return "T3 Code";
    if (/codex.*(?:desktop|app)/i.test(orig)) return "Codex app";
    if (/cursor/i.test(orig)) return "Cursor";
    if (/windsurf/i.test(orig)) return "Windsurf";
    if (/vscode|vs\s*code/i.test(orig)) return "VS Code";
    if (/^codex(?:_cli(?:_rs)?|_exec)?$/i.test(orig)) return null;
    return canonicalizeHost(orig);
  }

  if (source === "vscode") return "VS Code";
  return null;
}

/**
 * Detects the agent harness (Codex, Claude Code, Antigravity, OpenCode, Pi, etc.)
 * and outer host app (T3 Code, VS Code, Cursor, Codex app, GitHub Actions, etc.).
 */
export function detectPlatform({
  env = process.env,
  codexMeta = null,
  harnessOverride = null,
  hostOverride = null,
} = {}) {
  let harness = canonicalizeHarness(harnessOverride);
  if (!harness) {
    if (env.CODEX_THREAD_ID || env.CODEX_SANDBOX || env.CODEX_CI) {
      harness = "Codex";
    } else if (env.CLAUDECODE || env.CLAUDE_CODE_ENTRYPOINT) {
      harness = "Claude Code";
    } else if (env.ANTIGRAVITY_AGENT || env.ANTIGRAVITY_CONVERSATION_ID) {
      harness = "Antigravity";
    } else if (env.OPENCODE || env.OPENCODE_CLIENT || env.OPENCODE_SESSION_ID) {
      harness = "OpenCode";
    } else if (env.PI_CODING_AGENT_DIR || env.PI_SESSION_ID || env.PI_AGENT) {
      harness = "Pi";
    } else if (env.CURSOR_AGENT) {
      harness = "Cursor";
    }
  }

  let host = canonicalizeHost(hostOverride);
  if (!host) {
    const termProgram = env.TERM_PROGRAM ?? "";
    const askpass = env.VSCODE_GIT_ASKPASS_MAIN ?? env.VSCODE_GIT_ASKPASS_NODE ?? "";
    const codexHost = hostFromCodexMeta(codexMeta);

    if (
      env.T3CODE_THREAD_ID ||
      env.T3CODE_HOME ||
      env.T3_ACP_MCP_ENDPOINT ||
      codexHost === "T3 Code"
    ) {
      host = "T3 Code";
    } else if (env.GITHUB_ACTIONS === "true") {
      host = "GitHub Actions";
    } else if (
      env.CURSOR_TRACE_ID ||
      /cursor/i.test(termProgram) ||
      /cursor/i.test(askpass) ||
      codexHost === "Cursor"
    ) {
      host = "Cursor";
    } else if (
      env.WINDSURF_SESSION_ID ||
      /windsurf/i.test(termProgram) ||
      /windsurf/i.test(askpass) ||
      codexHost === "Windsurf"
    ) {
      host = "Windsurf";
    } else if (env.ZED_TERM === "true") {
      host = "Zed";
    } else if (codexHost === "Codex app") {
      host = "Codex app";
    } else if (env.ANTIGRAVITY_IDE || /antigravity/i.test(askpass)) {
      host = "Antigravity";
    } else if (
      env.CLAUDE_CODE_ENTRYPOINT === "claude-vscode" ||
      /^vscode$/i.test(termProgram) ||
      env.VSCODE_IPC_HOOK_CLI ||
      env.VSCODE_PID ||
      codexHost === "VS Code"
    ) {
      host = "VS Code";
    } else if (codexHost) {
      host = codexHost;
    }
  }

  let platform = null;
  if (harness && host) {
    if (harness.toLowerCase() === host.toLowerCase()) {
      platform = harness;
    } else if (harness === "Codex" && host === "Codex app") {
      platform = "Codex app";
    } else {
      platform = `${harness} in ${host}`;
    }
  } else {
    platform = harness ?? host ?? null;
  }

  return { harness, host, platform };
}

export function formatAttributionLine(model, platform) {
  return `> Written with **${model}** via **${platform}**`;
}

export async function detectAttribution({
  env = process.env,
  homeDir = homedir(),
  modelOverride = null,
  harnessOverride = null,
  hostOverride = null,
} = {}) {
  const codexMeta = await readCodexThreadMetadata({ env, homeDir });
  const { harness, host, platform } = detectPlatform({
    env,
    codexMeta,
    harnessOverride,
    hostOverride,
  });

  const warnings = [];
  let rawModel = null;
  let model = null;
  let modelSource = null;

  const normalizedOverride = modelOverride ? normalizeModelName(modelOverride) : null;
  const normalizedCodex = codexMeta?.model ? normalizeModelName(codexMeta.model) : null;

  if (normalizedOverride && !isVagueModelFamily(normalizedOverride)) {
    rawModel = modelOverride;
    model = normalizedOverride;
    modelSource = "cli-arg";
  } else if (normalizedCodex && !isVagueModelFamily(normalizedCodex)) {
    rawModel = codexMeta.model;
    model = normalizedCodex;
    modelSource = codexMeta.modelSource;
    if (normalizedOverride) {
      warnings.push(
        `Ignored vague --model "${modelOverride}" in favor of Codex thread model "${normalizedCodex}".`,
      );
    }
  } else {
    const candidate = normalizedOverride ?? normalizedCodex;
    if (candidate) {
      warnings.push(
        `Rejected vague model family "${candidate}". Exact model version/tier is required (for example, GPT-6.2 Sol, GPT-6.3 Astra, or Claude Opus 5.5).`,
      );
    } else if (env.CODEX_THREAD_ID?.trim() && !codexMeta?.model) {
      warnings.push(
        `Could not read exact model for CODEX_THREAD_ID "${env.CODEX_THREAD_ID.trim()}" from Codex session logs or state SQLite.`,
      );
    }
  }

  const missing = [];
  if (!model) missing.push("model");
  if (!platform) missing.push("platform");

  const status = missing.length === 0 ? "ok" : "incomplete";
  const line = status === "ok" ? formatAttributionLine(model, platform) : null;

  return {
    status,
    line,
    model,
    rawModel,
    modelSource,
    harness,
    host,
    platform,
    missing,
    warnings,
  };
}

function parseArgs(argv) {
  const options = {
    modelOverride: null,
    harnessOverride: null,
    hostOverride: null,
    json: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--json") {
      options.json = true;
    } else if (arg === "-h" || arg === "--help") {
      options.help = true;
    } else if (arg === "--model" && i + 1 < argv.length) {
      options.modelOverride = argv[++i];
    } else if (arg.startsWith("--model=")) {
      options.modelOverride = arg.slice("--model=".length);
    } else if (arg === "--harness" && i + 1 < argv.length) {
      options.harnessOverride = argv[++i];
    } else if (arg.startsWith("--harness=")) {
      options.harnessOverride = arg.slice("--harness=".length);
    } else if (arg === "--host" && i + 1 < argv.length) {
      options.hostOverride = argv[++i];
    } else if (arg.startsWith("--host=")) {
      options.hostOverride = arg.slice("--host=".length);
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }

  return options;
}

if (import.meta.main) {
  let options;
  try {
    options = parseArgs(process.argv.slice(2));
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }

  if (options.help) {
    console.log(
      [
        "Usage: node .agents/skills/github-contribution/scripts/detect-attribution.mjs [options]",
        "",
        "Options:",
        "  --model <id>       Exact model ID or name from runtime context",
        "  --harness <name>   Agent harness/CLI (Codex, Claude Code, Pi, OpenCode, Antigravity)",
        "  --host <name>      Host app/environment (T3 Code, VS Code, Cursor, GitHub Actions)",
        "  --json             Emit structured JSON diagnostics",
      ].join("\n"),
    );
    process.exit(0);
  }

  const result = await detectAttribution(options);
  if (options.json) {
    console.log(JSON.stringify(result, null, 2));
    process.exit(result.status === "ok" ? 0 : 2);
  }

  if (result.status === "ok") {
    console.log(result.line);
    process.exit(0);
  }

  const details = [];
  if (result.missing.includes("model")) {
    details.push("exact model");
  }
  if (result.missing.includes("platform")) {
    details.push("platform/app");
  }
  console.error(`Could not determine ${details.join(" and ")}.`);
  if (result.platform) {
    console.error(`Detected platform: ${result.platform}`);
  }
  if (result.model) {
    console.error(`Detected model: ${result.model}`);
  }
  for (const warning of result.warnings) {
    console.error(warning);
  }
  console.error(
    "Pass --model / --harness / --host if known from runtime context, or ask the contributor once before posting. Never post a vague model family such as GPT-6.",
  );
  process.exit(2);
}
