import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Parse the top-level `catalog:` and `catalogs.<name>:` package sets from `pnpm-workspace.yaml`.
 */
export function parseCatalogs(yamlText) {
  const defaultCatalog = new Set();
  const namedCatalogs = new Map();
  let mode = null;
  let currentNamed = null;

  for (const rawLine of yamlText.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, "");
    if (!line.trim()) continue;
    const indent = line.length - line.trimStart().length;
    const trimmed = line.trim();

    if (indent === 0) {
      if (trimmed === "catalog:") {
        mode = "default";
        currentNamed = null;
      } else if (trimmed === "catalogs:") {
        mode = "named";
        currentNamed = null;
      } else {
        mode = null;
        currentNamed = null;
      }
      continue;
    }

    if (mode === "default" && indent === 2) {
      const match = trimmed.match(/^["']?([^"':\s]+)["']?\s*:/);
      if (match) defaultCatalog.add(match[1]);
    } else if (mode === "named") {
      if (indent === 2 && trimmed.endsWith(":")) {
        currentNamed = trimmed.slice(0, -1).replace(/^["']|["']$/g, "");
        if (!namedCatalogs.has(currentNamed)) namedCatalogs.set(currentNamed, new Set());
      } else if (indent === 4 && currentNamed) {
        const match = trimmed.match(/^["']?([^"':\s]+)["']?\s*:/);
        if (match) namedCatalogs.get(currentNamed).add(match[1]);
      }
    }
  }

  return { defaultCatalog, namedCatalogs };
}

/**
 * Enforce workspace dependency and bundled-docs shipping invariants from `package.json` manifests.
 *
 * `manifests` is an array of `{ path, pkg, hasDocsReadme, readmeText }`.
 */
export function findWorkspaceDepViolations({ workspaceYaml, manifests }) {
  const { defaultCatalog, namedCatalogs } = parseCatalogs(workspaceYaml);
  const violations = [];

  const workspaceNames = new Set(
    manifests
      .filter(
        (entry) =>
          entry.path !== "package.json" && !entry.path.startsWith("packages/create/template/"),
      )
      .map((entry) => entry.pkg.name)
      .filter(Boolean),
  );

  // Track external dependency usage across non-template workspace manifests.
  const externalUsage = new Map();

  for (const entry of manifests) {
    const { path, pkg, hasDocsReadme, readmeText } = entry;
    const isTemplate = path === "packages/create/template/package.json";
    const isPublishedLibrary =
      path.startsWith("packages/") &&
      !isTemplate &&
      !pkg.private &&
      pkg.peerDependencies &&
      Object.keys(pkg.peerDependencies).length > 0;

    const deps = pkg.dependencies ?? {};
    const devDeps = pkg.devDependencies ?? {};
    const optDeps = pkg.optionalDependencies ?? {};
    const peerDeps = pkg.peerDependencies ?? {};
    const peerMeta = pkg.peerDependenciesMeta ?? {};

    for (const [sectionName, section] of [
      ["dependencies", deps],
      ["devDependencies", devDeps],
      ["optionalDependencies", optDeps],
    ]) {
      for (const [dep, spec] of Object.entries(section)) {
        if (typeof spec !== "string") continue;

        if (isTemplate) {
          if (spec.startsWith("catalog:")) {
            violations.push(
              `${path} (${sectionName}.${dep}): starter template must pin its own versions instead of using "${spec}".`,
            );
          }
          continue;
        }

        if (workspaceNames.has(dep)) {
          if (!spec.startsWith("workspace:")) {
            violations.push(
              `${path} (${sectionName}.${dep}): internal workspace package must use "workspace:" instead of "${spec}".`,
            );
          }
          continue;
        }

        const list = externalUsage.get(dep) ?? [];
        list.push({ path, sectionName, spec });
        externalUsage.set(dep, list);

        const inDefault = defaultCatalog.has(dep);
        const inNamed = [...namedCatalogs.values()].some((set) => set.has(dep));
        if ((inDefault || inNamed) && !spec.startsWith("catalog:")) {
          violations.push(
            `${path} (${sectionName}.${dep}): "${dep}" is in pnpm-workspace.yaml catalog; use "catalog:" instead of "${spec}".`,
          );
        }
      }
    }

    if (!isTemplate) {
      const usesViteDts =
        Object.hasOwn(devDeps, "vite-plugin-dts") || Object.hasOwn(deps, "vite-plugin-dts");
      const tsSpec = devDeps.typescript ?? deps.typescript;
      if (usesViteDts) {
        if (tsSpec !== "catalog:") {
          violations.push(
            `${path}: packages using vite-plugin-dts must keep "typescript": "catalog:" (TypeScript 6 compiler API).`,
          );
        }
        if (devDeps["@typescript/native"] !== "catalog:") {
          violations.push(
            `${path}: packages using vite-plugin-dts must also declare "@typescript/native": "catalog:" in devDependencies.`,
          );
        }
      } else if (tsSpec !== undefined && tsSpec !== "catalog:native") {
        violations.push(
          `${path}: packages that only run tsc must use "typescript": "catalog:native" instead of "${tsSpec}".`,
        );
      }
    }

    if (isPublishedLibrary) {
      for (const peer of Object.keys(peerDeps)) {
        if (Object.hasOwn(deps, peer) || Object.hasOwn(optDeps, peer)) {
          violations.push(
            `${path}: published library must not list peerDependency "${peer}" in dependencies or optionalDependencies; mirror it in devDependencies only.`,
          );
        }
        if (peerMeta[peer]?.optional) continue;
        if (!Object.hasOwn(devDeps, peer)) {
          violations.push(
            `${path}: published library must mirror required peerDependency "${peer}" in devDependencies.`,
          );
        }
      }
    }

    if (hasDocsReadme && path.startsWith("packages/") && !isTemplate) {
      const files = Array.isArray(pkg.files) ? pkg.files : [];
      const shipsDocs = files.some(
        (item) => item === "docs" || item === "docs/" || item === "docs/**",
      );
      if (!shipsDocs) {
        violations.push(
          `${path}: package has docs/README.md but does not include "docs" in package.json "files".`,
        );
      }
      const expectedRef = `node_modules/${pkg.name}/docs/README.md`;
      if (!readmeText || !readmeText.includes(expectedRef)) {
        violations.push(
          `${path}: package README.md must point readers and agents to \`${expectedRef}\`.`,
        );
      }
    }
  }

  for (const [dep, uses] of externalUsage) {
    const distinctPackages = new Set(uses.map((u) => u.path));
    if (distinctPackages.size < 2) continue;
    for (const { path, sectionName, spec } of uses) {
      if (!spec.startsWith("catalog:")) {
        violations.push(
          `${path} (${sectionName}.${dep}): "${dep}" is used in ${distinctPackages.size} workspace packages; move its version to pnpm-workspace.yaml catalog and use "catalog:".`,
        );
      }
    }
  }

  return violations.sort();
}

function discoverManifests(rootDir) {
  const paths = ["package.json"];
  for (const parent of ["packages", "apps"]) {
    const dir = join(rootDir, parent);
    if (!existsSync(dir)) continue;
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const rel = `${parent}/${entry.name}/package.json`;
      if (existsSync(join(rootDir, rel))) paths.push(rel);
    }
  }
  const templatePkg = "packages/create/template/package.json";
  if (existsSync(join(rootDir, templatePkg))) paths.push(templatePkg);

  return paths.sort().map((rel) => {
    const dir = rel === "package.json" ? rootDir : join(rootDir, rel, "..");
    const readmePath = join(dir, "README.md");
    return {
      path: rel,
      pkg: JSON.parse(readFileSync(join(rootDir, rel), "utf8")),
      hasDocsReadme: existsSync(join(dir, "docs/README.md")),
      readmeText: existsSync(readmePath) ? readFileSync(readmePath, "utf8") : "",
    };
  });
}

if (import.meta.main) {
  const rootDir = process.cwd();
  const workspaceYaml = readFileSync(join(rootDir, "pnpm-workspace.yaml"), "utf8");
  const manifests = discoverManifests(rootDir);
  const violations = findWorkspaceDepViolations({ workspaceYaml, manifests });
  if (violations.length > 0) {
    console.error("Workspace dependency and package docs policy violations:\n");
    for (const violation of violations) console.error(`  ${violation}`);
    process.exit(1);
  }
}
