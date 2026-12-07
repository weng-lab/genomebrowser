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

/**
 * Lists `[indexPath, exportName]` pairs for public exports missing from `docs/03-reference/README.md`.
 */
export function findUndocumentedExports(entries) {
  const missing = [];
  for (const { entrySource, indexPath, indexMarkdown } of entries) {
    const documented = new Set();
    for (const [, token] of indexMarkdown.matchAll(/`([A-Za-z_][A-Za-z0-9_]*)`/g)) {
      documented.add(token);
    }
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
