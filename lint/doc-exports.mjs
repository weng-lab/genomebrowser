import { globSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { parseSync } from "oxc-parser";

function readExports(path, source) {
  const { module, errors } = parseSync(path, source);
  if (errors.length) throw new Error(`${path}: ${errors[0].message}`);

  const names = new Set();
  let hasWildcard = false;
  for (const { entries } of module.staticExports) {
    for (const { exportName } of entries) {
      if (exportName.kind === "None") hasWildcard = true;
      else names.add(exportName.name ?? "default");
    }
  }
  return { names, hasWildcard };
}

function splitTableCells(line) {
  const trimmed = line.trim();
  if (!trimmed.startsWith("|")) return null;
  const inner = trimmed.replace(/^\|/, "").replace(/\|$/, "");
  return inner.split("|").map((cell) => cell.trim());
}

function isSeparatorRow(cells) {
  return cells.length > 0 && cells.every((cell) => /^:?-{3,}:?$/.test(cell));
}

/** An index table without an Import column describes the package root. */
function extractIndexedExports(indexMarkdown) {
  const lines = indexMarkdown.split(/\r?\n/);
  const documented = new Map();
  let inIndexSection = false;
  let inCodeFence = false;
  let columns;

  for (const [index, line] of lines.entries()) {
    const trimmed = line.trim();
    if (/^```/.test(trimmed)) {
      inCodeFence = !inCodeFence;
      columns = undefined;
      continue;
    }
    if (inCodeFence) continue;
    if (/^##\s+/.test(trimmed)) {
      inIndexSection = /^##\s+Public export index\b/i.test(trimmed);
      columns = undefined;
      continue;
    }
    if (!inIndexSection) continue;

    const cells = splitTableCells(line);
    if (!cells) {
      columns = undefined;
      continue;
    }
    if (!columns) {
      const exports = cells.findIndex((cell) => /^exports?$/i.test(cell));
      if (exports !== -1 && isSeparatorRow(splitTableCells(lines[index + 1] ?? "") ?? [])) {
        columns = { exports, path: cells.findIndex((cell) => /^import$/i.test(cell)) };
      }
      continue;
    }
    if (isSeparatorRow(cells)) continue;

    const path = columns.path === -1 ? "root" : cells[columns.path]?.replaceAll("`", "");
    if (!path) continue;
    const names = documented.get(path) ?? new Set();
    for (const [, token] of (cells[columns.exports] ?? "").matchAll(/`([\w$]+)`/g)) {
      names.add(token);
    }
    documented.set(path, names);
  }
  return documented;
}

/** Compare the index with each public entry before a build, including type-only exports. */
export function findExportIndexIssues(packageExports, indexMarkdown, readSource) {
  const index = extractIndexedExports(indexMarkdown);
  const issues = [];
  for (const [subpath, entry] of Object.entries(packageExports)) {
    const path = subpath === "." ? "root" : subpath.slice(1);
    const documented = index.get(path);
    index.delete(path);
    if (subpath.endsWith(".json")) {
      if (!documented) issues.push(["missing", path]);
      continue;
    }
    // Reader emits dist/lib.d.ts. The other libraries keep the src/ prefix.
    const declaration = entry?.types?.match(/^\.\/dist\/(?:src\/)?(.+)\.d\.ts$/);
    if (!declaration) {
      throw new Error(
        `Cannot locate the source for ${subpath}. Check its types path in package.json.`,
      );
    }
    const sourcePath = `src/${declaration[1]}.ts`;
    const { names, hasWildcard } = readExports(sourcePath, readSource(sourcePath));
    for (const name of names) {
      if (!documented?.has(name)) issues.push(["missing", path, name]);
    }
    // An export * can supply additional names from another file.
    if (!hasWildcard && documented) {
      for (const name of documented.difference(names)) issues.push(["stale", path, name]);
    }
  }
  for (const path of index.keys()) issues.push(["stale", path]);
  return issues;
}

if (import.meta.main) {
  for (const manifestPath of globSync("packages/*/package.json").sort()) {
    const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
    if (manifest.private || !manifest.exports) continue;

    const dir = dirname(manifestPath);
    const indexPath = join(dir, "docs/03-reference/README.md");
    const issues = findExportIndexIssues(
      manifest.exports,
      readFileSync(indexPath, "utf8"),
      (sourcePath) => readFileSync(join(dir, sourcePath), "utf8"),
    );
    for (const [kind, path, name] of issues) {
      const entry = name ? `\`${name}\` under \`${path}\`` : `\`${path}\``;
      const fix = kind === "missing" ? `add ${entry} to` : `remove ${entry} from`;
      console.error(`${indexPath}: ${fix} the public export index.`);
      process.exitCode = 1;
    }
  }
}
