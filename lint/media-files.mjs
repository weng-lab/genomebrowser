import { execFileSync } from "node:child_process";

const MEDIA_EXT_RE = /\.(?:png|jpe?g|webp|gif|mp4|mov|webm)$/i;

/**
 * Lists tracked screenshots or recordings committed to the repository.
 * Media for PRs and issues should be uploaded with `gh --attach`, not committed.
 */
export function findCommittedMediaFiles(paths) {
  return paths.filter((path) => path && MEDIA_EXT_RE.test(path)).sort();
}

if (import.meta.main) {
  const paths = execFileSync("git", ["ls-files", "-z"], { encoding: "utf8" }).split("\0");
  const committed = findCommittedMediaFiles(paths);
  if (committed.length > 0) {
    console.error(
      "Do not commit screenshots or recordings to the repository. Upload media directly to the PR or issue with `gh --attach` instead:\n",
    );
    for (const path of committed) console.error(`  ${path}`);
    process.exit(1);
  }
}
