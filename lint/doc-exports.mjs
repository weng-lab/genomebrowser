import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const PACKAGE_ENTRIES = [
  { entry: "packages/core/src/lib.ts", index: "packages/core/docs/03-reference/README.md" },
  { entry: "packages/reader/src/lib.ts", index: "packages/reader/docs/03-reference/README.md" },
  { entry: "packages/tracks/src/lib.ts", index: "packages/tracks/docs/03-reference/README.md" },
  { entry: "packages/ui/src/lib.ts", index: "packages/ui/docs/03-reference/README.md" },
];

function stripComments(source) {
  return source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
}

/** Extracts all named runtime and type export identifiers from a package entry file. */
export function extractNamedExports(source) {
  const clean = stripComments(source);
  const exports = new Set();

  for (const [, block] of clean.matchAll(/\bexport\s+(?:type\s+)?\{([^}]*)\}/g)) {
    for (const rawItem of block.split(",")) {
      const item = rawItem.trim().replace(/^type\s+/, "");
      if (!item) continue;
      const name = item
        .split(/\s+as\s+/)
        .at(-1)
        ?.trim();
      if (name && /^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) exports.add(name);
    }
  }

  for (const [, name] of clean.matchAll(
    /\bexport\s+(?:declare\s+)?(?:const|let|var|function|class|type|interface|enum)\s+([A-Za-z_][A-Za-z0-9_]*)/g,
  )) {
    exports.add(name);
  }

  return [...exports].sort();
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

/**
 * Extracts backticked export identifiers listed in the `Exports` column of tables
 * inside the `## Public export index` section of `docs/03-reference/README.md`.
 */
function extractIndexedExports(indexMarkdown) {
  const lines = indexMarkdown.split(/\r?\n/);
  const documented = new Set();
  let inIndexSection = false;
  let inCodeFence = false;
  let exportsCol = -1;
  let awaitingSeparator = false;

  for (const line of lines) {
    const trimmed = line.trim();
    if (/^```/.test(trimmed)) {
      inCodeFence = !inCodeFence;
      exportsCol = -1;
      awaitingSeparator = false;
      continue;
    }
    if (inCodeFence) continue;

    if (/^##\s+/.test(trimmed)) {
      inIndexSection = /^##\s+Public export index\b/i.test(trimmed);
      exportsCol = -1;
      awaitingSeparator = false;
      continue;
    }
    if (!inIndexSection) continue;

    const cells = splitTableCells(line);
    if (!cells) {
      exportsCol = -1;
      awaitingSeparator = false;
      continue;
    }

    if (awaitingSeparator) {
      if (!isSeparatorRow(cells)) exportsCol = -1;
      awaitingSeparator = false;
      continue;
    }

    if (exportsCol === -1) {
      const col = cells.findIndex((cell) => /^exports?$/i.test(cell));
      if (col !== -1) {
        exportsCol = col;
        awaitingSeparator = true;
      }
      continue;
    }

    const exportsCell = cells[exportsCol] ?? "";
    for (const [, token] of exportsCell.matchAll(/`([A-Za-z_][A-Za-z0-9_]*)`/g)) {
      documented.add(token);
    }
  }

  return documented;
}

/**
 * Lists `[indexPath, exportName]` pairs for public exports missing from `docs/03-reference/README.md`.
 */
export function findUndocumentedExports(entries) {
  const missing = [];
  for (const { entrySource, indexPath, indexMarkdown } of entries) {
    const documented = extractIndexedExports(indexMarkdown);
    for (const name of extractNamedExports(entrySource)) {
      if (!documented.has(name)) missing.push([indexPath, name]);
    }
  }
  return missing;
}

if (import.meta.main) {
  const rootDir = process.cwd();
  const entries = PACKAGE_ENTRIES.filter(
    ({ entry, index }) => existsSync(join(rootDir, entry)) && existsSync(join(rootDir, index)),
  ).map(({ entry, index }) => ({
    entrySource: readFileSync(join(rootDir, entry), "utf8"),
    indexPath: index,
    indexMarkdown: readFileSync(join(rootDir, index), "utf8"),
  }));

  const missing = findUndocumentedExports(entries);
  if (missing.length > 0) {
    console.error(
      "These public package exports are missing from their docs/03-reference/README.md export index:\n",
    );
    for (const [indexPath, name] of missing) console.error(`  ${indexPath}: \`${name}\``);
    process.exit(1);
  }
}
