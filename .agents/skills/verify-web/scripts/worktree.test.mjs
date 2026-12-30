import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { launchWorktree, removeWorktree } from "./worktree.mjs";

test("launch snapshots the working files and cleanup removes only the owned worktree", (t) => {
  const root = mkdtempSync(join(tmpdir(), "verify-web-test-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const git = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8" });
  const write = (name, content) => writeFileSync(join(root, name), content);
  git("init", "-q");
  mkdirSync(join(root, "apps/web"), { recursive: true });
  write(".gitignore", "*.local\n.next/\n");
  write("apps/web/kept", "original");
  write("apps/web/deleted", "original");
  write(
    "launch.mjs",
    `
    import { writeFileSync } from "node:fs";
    writeFileSync(${JSON.stringify(join(root, "result"))}, process.cwd());
    if (process.argv.includes("--fail")) process.exit(1);
  `,
  );
  git("add", ".");
  git(
    "-c",
    "commit.gpgsign=false",
    "-c",
    "user.name=Test",
    "-c",
    "user.email=test@example.com",
    "commit",
    "-qm",
    "fixture",
  );
  write("staged", "staged");
  git("add", "staged");
  write("staged", "edited");
  rmSync(join(root, "apps/web/deleted"));
  write("new file\nwith newline", Buffer.from([0, 1, 2]));
  write("apps/web/.env.local", "dummy");
  mkdirSync(join(root, "apps/web/.next"));
  write("apps/web/.next/lock", "busy");

  // Stand in for the package manager, keeping real Git and the child launch boundary.
  writeFileSync(join(root, "pnpm"), '#!/bin/sh\necho "$*" >> commands\n', { mode: 0o755 });
  const path = process.env.PATH;
  process.env.PATH = root + ":" + path;
  t.after(() => {
    process.env.PATH = path;
  });
  const launch = (...args) => launchWorktree(root, join(root, "launch.mjs"), "test", args);
  const result = () => readFileSync(join(root, "result"), "utf8");
  const before = git("worktree", "list", "--porcelain");
  for (const live of [false, true]) {
    launch(...(live ? ["--live"] : []));
    const tree = result();
    try {
      assert.equal(readFileSync(join(tree, "staged"), "utf8"), "edited");
      assert.deepEqual(readFileSync(join(tree, "new file\nwith newline")), Buffer.from([0, 1, 2]));
      assert.equal(existsSync(join(tree, "apps/web/deleted")), false);
      assert.equal(existsSync(join(tree, "apps/web/.next")), false);
      const env = join(tree, "apps/web/.env.local");
      assert.equal(existsSync(env), live);
      if (live) assert.equal(statSync(env).mode & 0o777, 0o600);
      assert.equal(
        readFileSync(join(tree, "commands"), "utf8"),
        "install --frozen-lockfile --offline\nexec turbo run build --filter=@weng-lab/web^...\n",
      );
      assert.throws(() => removeWorktree(root, root, "test"), /unexpected worktree/);
      assert.throws(() => removeWorktree(root, tree, "other"), /does not belong/);
    } finally {
      removeWorktree(root, tree, "test");
    }
    assert.equal(existsSync(tree), false);
  }
  assert.throws(() => launch("--live", "--fail"), /launch failed/);
  assert.equal(existsSync(result()), false);
  write("pnpm", "#!/bin/sh\nexit 1\n");
  assert.throws(() => launch("--live"), /pnpm install/);
  assert.equal(git("worktree", "list", "--porcelain"), before);
  assert.equal(git("show", ":staged"), "staged");
});
