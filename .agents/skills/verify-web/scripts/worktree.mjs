import { execFileSync, spawnSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmdirSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { dirname, join, relative } from "node:path";

const cache = join(homedir(), ".cache");
const envFile = "apps/web/.env.local";

function git(cwd, ...args) {
  return execFileSync("git", args, { cwd, maxBuffer: 64 * 1024 * 1024, stdio: "pipe" });
}

// Keep ownership outside the working files so the snapshot cannot supply it.
function ownerFile(tree) {
  return join(git(tree, "rev-parse", "--absolute-git-dir").toString().trim(), "verify-web-run");
}

export function removeWorktree(root, tree, runId) {
  if (dirname(tree) !== cache || !/^gb-verify-[a-zA-Z0-9]{6}$/.test(relative(cache, tree))) {
    throw new Error(`Refusing to remove unexpected worktree: ${tree}`);
  }
  const owner = ownerFile(tree);
  if (!existsSync(owner) || readFileSync(owner, "utf8") !== runId) {
    throw new Error(`Worktree does not belong to this run: ${tree}`);
  }
  git(root, "worktree", "remove", "--force", tree);
}

export function launchWorktree(root, script, runId, args) {
  // Enumerate before creating anything. Nested repositories are directory entries.
  const files = git(root, "ls-files", "--others", "--exclude-standard", "-z")
    .toString()
    .split("\0");
  if (git(root, "ls-files", "--", envFile).length) {
    throw new Error(`Refusing to snapshot a tracked ${envFile}`);
  }
  mkdirSync(cache, { recursive: true });
  const tree = mkdtempSync(join(cache, "gb-verify-"));
  let added = false;
  let launched = false;
  try {
    git(root, "worktree", "add", "--detach", tree, "HEAD");
    added = true;
    writeFileSync(ownerFile(tree), runId, { flag: "wx" });
    // Compare the working files directly with HEAD to include staged and unstaged changes.
    const patch = git(root, "diff", "--binary", "--no-ext-diff", "--no-textconv", "HEAD");
    if (patch.length) {
      execFileSync("git", ["apply", "--whitespace=nowarn"], {
        cwd: tree,
        input: patch,
        stdio: "pipe",
      });
    }
    for (const file of files) {
      if (!file || file.endsWith("/") || file === envFile) continue;
      cpSync(join(root, file), join(tree, file), { verbatimSymlinks: true });
    }

    for (const command of [
      ["install", "--frozen-lockfile", "--offline"],
      ["exec", "turbo", "run", "build", "--filter=@weng-lab/web^..."],
    ]) {
      execFileSync("pnpm", command, { cwd: tree, stdio: ["ignore", 2, 2] });
    }

    if (args.includes("--live") && existsSync(join(root, envFile))) {
      writeFileSync(join(tree, envFile), readFileSync(join(root, envFile)), {
        flag: "wx",
        mode: 0o600,
      });
    }
    const child = spawnSync(
      process.execPath,
      [join(tree, relative(root, script)), "launch", "--run-id", runId, ...args],
      {
        cwd: tree,
        env: { ...process.env, GB_VERIFY_TEMP_WORKTREE: tree },
        stdio: "inherit",
      },
    );
    if (child.error) throw child.error;
    launched = child.status === 0;
    if (!launched) throw new Error("Temporary worktree launch failed.");
  } finally {
    if (!launched) {
      if (added) git(root, "worktree", "remove", "--force", tree);
      else if (existsSync(tree)) rmdirSync(tree);
    }
  }
}
