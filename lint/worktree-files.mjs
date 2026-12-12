import { execFileSync } from "node:child_process";
import { existsSync, lstatSync, readFileSync } from "node:fs";

/** Include new files before staging, skip ignored additions and unstaged deletions. */
export function worktreePaths(...patterns) {
  return execFileSync(
    "git",
    ["ls-files", "-z", "--cached", "--others", "--exclude-standard", "--", ...patterns],
    { encoding: "utf8" },
  )
    .split("\0")
    .filter((path) => path && existsSync(path));
}

export function readWorktreeFiles(...patterns) {
  const files = new Map();
  for (const path of worktreePaths(...patterns)) {
    // Never follow an untracked symlink to read a file outside the checkout.
    if (lstatSync(path).isFile()) files.set(path, readFileSync(path, "utf8"));
  }
  return files;
}
