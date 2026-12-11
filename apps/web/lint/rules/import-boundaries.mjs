import { existsSync } from "node:fs";
import { dirname, isAbsolute, posix, resolve } from "node:path";

/**
 * Allowed cross-feature dependencies in `apps/web/features/**`.
 * Unlisted features default to `[]` (no cross-feature dependencies allowed).
 * Must remain strictly acyclic; tested in `apps/web/lint/policy.test.mjs`.
 */
export const allowedFeatureDeps = {
  sessions: ["browser", "account"],
  mcp: ["sessions", "account"],
  agent: ["mcp", "sessions", "account"],
  // Collection tracks are browser tracks; sessions stay out, so the app layer connects the two.
  collections: ["browser", "account"],
};

const DB_PACKAGES = ["drizzle-orm", "drizzle-kit", "pg"];
const REDIS_PACKAGES = ["redis"];
const COMMAND_FORBIDDEN_PACKAGES = [
  "react",
  "react-dom",
  "@weng-lab/genomebrowser-ui",
  "@weng-lab/genomic-reader",
  "server-only",
];

function toPosix(filePath) {
  return filePath.replaceAll("\\", "/");
}

function matchesPackage(spec, pkg) {
  return spec === pkg || spec.startsWith(`${pkg}/`);
}

function matchesAnyPackage(spec, pkgs) {
  return pkgs.some((pkg) => matchesPackage(spec, pkg));
}

function hasSegment(pathStr, segment) {
  return pathStr.split("/").includes(segment);
}

/**
 * Normalize a relative import from `fromRel` (e.g. `apps/web/features/a/foo.ts`)
 * into a canonical repo-relative path without extension or trailing `/index`.
 */
function normalizeRelativeImport(fromRel, spec) {
  const normalized = posix.normalize(posix.join(posix.dirname(fromRel), spec));
  return normalized.replace(/\.(?:[cm]?[jt]sx?)$/, "").replace(/\/index$/, "");
}

function getWebPaths(context) {
  const filename = context.filename ?? context.getFilename?.();
  if (!filename || filename === "<input>") {
    return null;
  }
  const cwd = context.cwd ?? context.getCwd?.() ?? process.cwd();
  const abs = isAbsolute(filename) ? filename : resolve(cwd, filename);
  const absPosix = toPosix(abs);
  const marker = "/apps/web/";
  const index = absPosix.lastIndexOf(marker);
  if (index === -1) {
    return null;
  }
  return { abs, rel: absPosix.slice(index + 1) };
}

function isTestFile(rel) {
  return (
    rel.startsWith("apps/web/test/") ||
    /(?:^|\/)__tests__\//.test(rel) ||
    /\.(?:test|spec)\.[^/]+$/.test(rel)
  );
}

function webLayer(rel, { isTarget = false } = {}) {
  const rest = rel.slice("apps/web/".length);
  const parts = rest.split("/");
  const top = parts[0];
  if (top === "features" && (isTarget ? parts.length >= 2 : parts.length >= 3)) {
    return {
      layer: "feature",
      feature: parts[1],
      isServer: parts.includes("server"),
      isCommand: parts[2] === "commands",
    };
  }
  if (top === "platform") {
    return { layer: "platform", isServer: parts[1] === "server" };
  }
  if (top === "shared") {
    return { layer: "shared", sub: parts[1] };
  }
  if (top === "agent") {
    return { layer: "agent" };
  }
  if (top === "app") {
    return { layer: "app", isApi: parts[1] === "api" };
  }
  if (rest === "server.ts" || (isTarget && rest === "server")) {
    return { layer: "server-entry" };
  }
  if (rest === "proxy.ts" || (isTarget && rest === "proxy")) {
    return { layer: "proxy" };
  }
  if (rest === "drizzle.config.ts") {
    return { layer: "drizzle-config" };
  }
  return { layer: "other" };
}

function canUseDatabase(info) {
  return (
    (info.layer === "platform" && info.isServer) ||
    (info.layer === "feature" && info.isServer) ||
    info.layer === "server-entry" ||
    info.layer === "drizzle-config"
  );
}

function canUseRedis(info) {
  return (
    (info.layer === "platform" && info.isServer) ||
    (info.layer === "feature" && info.isServer) ||
    info.layer === "server-entry"
  );
}

function canUsePlatformServer(info) {
  return (
    (info.layer === "platform" && info.isServer) ||
    (info.layer === "feature" && info.isServer) ||
    info.layer === "server-entry" ||
    info.layer === "agent" ||
    (info.layer === "app" && info.isApi)
  );
}

function canUseFeatureServer(info) {
  return (
    (info.layer === "feature" && info.isServer) ||
    info.layer === "server-entry" ||
    info.layer === "proxy" ||
    (info.layer === "app" && info.isApi) ||
    info.layer === "agent"
  );
}

function isTypeOnlyImport(node) {
  if (node.importKind === "type") {
    return true;
  }
  return (
    Array.isArray(node.specifiers) &&
    node.specifiers.length > 0 &&
    node.specifiers.every((specifier) => specifier.importKind === "type")
  );
}

function isTypeOnlyExport(node) {
  if (node.exportKind === "type") {
    return true;
  }
  return (
    Array.isArray(node.specifiers) &&
    node.specifiers.length > 0 &&
    node.specifiers.every((specifier) => specifier.exportKind === "type")
  );
}

function resolvesToTsxModule(fromAbs, spec) {
  if (/\.[cm]?[jt]sx$/i.test(spec)) {
    return true;
  }
  if (!fromAbs || !spec.startsWith(".")) {
    return false;
  }
  const absTarget = resolve(dirname(fromAbs), spec);
  if (/\.[cm]?js$/i.test(spec)) {
    const stem = absTarget.replace(/\.[cm]?js$/i, "");
    return !existsSync(absTarget) && (existsSync(`${stem}.tsx`) || existsSync(`${stem}.jsx`));
  }
  return (
    existsSync(`${absTarget}.tsx`) ||
    existsSync(`${absTarget}.jsx`) ||
    existsSync(resolve(absTarget, "index.tsx")) ||
    existsSync(resolve(absTarget, "index.jsx"))
  );
}

export const importBoundaries = {
  meta: {
    type: "problem",
    docs: {
      description:
        "Enforce layer, cross-feature, isomorphism, and server import boundaries in apps/web.",
    },
    messages: {
      violation: "{{message}}",
    },
  },
  create(context) {
    const paths = getWebPaths(context);
    if (!paths || isTestFile(paths.rel)) {
      return {};
    }

    const { abs: fromAbs, rel: fromRel } = paths;
    const from = webLayer(fromRel);

    function report(node, message) {
      context.report({ node, messageId: "violation", data: { message } });
    }

    function checkSpecifier(node, spec, { isTypeOnly = false } = {}) {
      if (typeof spec !== "string") {
        return;
      }

      // 1. Database and Redis driver placement across apps/web
      if (matchesAnyPackage(spec, DB_PACKAGES) && !canUseDatabase(from)) {
        const message =
          from.layer === "agent"
            ? "Database access belongs in Next.js feature server modules, not Eve agent files."
            : "Database access belongs in platform/server, feature server modules, or apps/web/server.ts.";
        report(node, message);
        return;
      }

      if (matchesAnyPackage(spec, REDIS_PACKAGES) && !canUseRedis(from)) {
        report(
          node,
          "Redis connections belong in platform/server, feature server modules, or apps/web/server.ts.",
        );
        return;
      }

      const isRelative = spec.startsWith(".");
      const targetRel = isRelative ? normalizeRelativeImport(fromRel, spec) : null;
      const target =
        targetRel && targetRel.startsWith("apps/web/")
          ? webLayer(targetRel, { isTarget: true })
          : null;

      // Prevent non-server code from reaching server-only platform or feature server modules
      if (target?.layer === "platform" && target.isServer && !canUsePlatformServer(from)) {
        report(
          node,
          "Platform server modules may only be imported from server modules, Eve agent code, API routes, or apps/web/server.ts.",
        );
        return;
      }

      if (target?.layer === "feature" && target.isServer && !canUseFeatureServer(from)) {
        report(
          node,
          "Feature server modules may only be imported from server modules, Eve agent code, API routes, apps/web/server.ts, or apps/web/proxy.ts.",
        );
        return;
      }

      // 2. Platform layer isolation
      if (from.layer === "platform") {
        if (
          target &&
          (target.layer === "feature" ||
            target.layer === "shared" ||
            target.layer === "app" ||
            target.layer === "server-entry" ||
            target.layer === "agent")
        ) {
          report(
            node,
            "apps/web/platform/ is domain-agnostic infrastructure and must not import features, shared, app, apps/web/server.ts, or agent.",
          );
          return;
        }
        if (!from.isServer && matchesPackage(spec, "server-only")) {
          report(node, "Non-server platform modules must not import server-only code.");
          return;
        }
      }

      // 3. Shared layer isolation (including shared/workspace and shared/ui)
      if (from.layer === "shared") {
        if (matchesPackage(spec, "server-only")) {
          report(node, "Shared modules must not import server-only.");
          return;
        }
        if (
          target &&
          (target.layer === "feature" ||
            target.layer === "platform" ||
            target.layer === "app" ||
            target.layer === "server-entry" ||
            target.layer === "agent")
        ) {
          report(
            node,
            "Shared modules must not depend on features, platform, app, apps/web/server.ts, or agent.",
          );
          return;
        }
        if (isRelative && hasSegment(targetRel, "server")) {
          report(node, "Shared modules must not import server modules.");
          return;
        }
        if (from.sub === "workspace" && spec.startsWith("@weng-lab/")) {
          report(
            node,
            "Workspace components own presentation; product behavior belongs in features.",
          );
          return;
        }
        if (from.sub === "ui") {
          if (spec.startsWith("@weng-lab/")) {
            report(
              node,
              "Design-system components own presentation; product behavior belongs in features.",
            );
            return;
          }
          if (target?.layer === "shared" && target.sub === "workspace") {
            report(
              node,
              "Design-system components sit below the workspace frame. Move what both need into shared/ui.",
            );
            return;
          }
        }
      }

      // 4. Eve agent layer isolation
      if (from.layer === "agent") {
        if (matchesPackage(spec, "server-only")) {
          report(
            node,
            "Eve agent modules run in Nitro outside Next.js and must not import server-only.",
          );
          return;
        }
        if (target && (target.layer === "app" || target.layer === "server-entry")) {
          report(
            node,
            "Agent definitions run in Eve; they must not import Next.js routes or apps/web/server.ts.",
          );
          return;
        }
        if (
          matchesAnyPackage(spec, ["react", "react-dom"]) ||
          spec.startsWith("@mui/") ||
          (isRelative && resolvesToTsxModule(fromAbs, spec)) ||
          (target?.layer === "feature" && hasSegment(targetRel, "components"))
        ) {
          report(
            node,
            "Eve agent modules run in Nitro and must not import React, MUI, TSX modules, or feature UI components.",
          );
          return;
        }
        if (
          target?.layer === "feature" &&
          target.isServer &&
          targetRel === `apps/web/features/${target.feature}/server/table`
        ) {
          report(
            node,
            "Eve agent modules must not import database table definitions (features/*/server/table).",
          );
          return;
        }
      }

      // 5. App route layer boundaries
      if (from.layer === "app") {
        if (target?.layer === "agent") {
          report(
            node,
            "Next.js app routes must not import Eve agent definitions under apps/web/agent.",
          );
          return;
        }
        if (!from.isApi) {
          if (target?.layer === "server-entry") {
            report(
              node,
              "Non-API app routes must not import apps/web/server.ts. Route server calls through app/api/**.",
            );
            return;
          }
        } else {
          if (
            targetRel === "apps/web/platform/server/database" ||
            targetRel === "apps/web/platform/server/redis"
          ) {
            report(
              node,
              "API routes must wire through apps/web/server.ts and feature server modules, not platform/server/database or platform/server/redis directly.",
            );
            return;
          }
          if (target?.layer === "shared" && target.sub === "ui") {
            report(node, "API routes must not import shared/ui modules.");
            return;
          }
        }
      }

      // 6. Feature layer boundaries (app/server.ts/agent, isomorphic commands, cross-feature allowlist)
      if (from.layer === "feature") {
        if (
          target &&
          (target.layer === "app" || target.layer === "server-entry" || target.layer === "agent")
        ) {
          report(
            node,
            "Features expose capabilities to routes, apps/web/server.ts, and Eve; they must not import app, apps/web/server.ts, or apps/web/agent.",
          );
          return;
        }

        if (from.isCommand) {
          if (matchesAnyPackage(spec, COMMAND_FORBIDDEN_PACKAGES) || spec.startsWith("@mui/")) {
            report(
              node,
              `Command modules under features/*/commands/ must stay isomorphic and cannot import ${spec}.`,
            );
            return;
          }
          if (
            !isTypeOnly &&
            (spec === "@weng-lab/genomebrowser" ||
              matchesPackage(spec, "@weng-lab/genomebrowser-tracks"))
          ) {
            report(
              node,
              `Command modules under features/*/commands/ must stay isomorphic and cannot import ${spec} at runtime (use \`import type\` for types or a non-React subpath).`,
            );
            return;
          }
          if (
            isRelative &&
            (resolvesToTsxModule(fromAbs, spec) ||
              hasSegment(targetRel, "components") ||
              hasSegment(targetRel, "server"))
          ) {
            report(
              node,
              `Command modules under features/*/commands/ must stay isomorphic and cannot import UI/TSX or server module ${spec}.`,
            );
            return;
          }
        }

        if (target?.layer === "feature" && target.feature !== from.feature) {
          const allowed = allowedFeatureDeps[from.feature] ?? [];
          if (!allowed.includes(target.feature)) {
            report(
              node,
              `Feature "${from.feature}" may not import from feature "${target.feature}" (${targetRel}). Allowed dependencies for "${from.feature}": ${allowed.length > 0 ? allowed.join(", ") : "none"}.`,
            );
          }
        }
      }
    }

    return {
      Program(node) {
        if (from.layer === "feature" && from.isCommand && fromRel.endsWith(".tsx")) {
          report(
            node,
            "Command modules under features/*/commands/ must be isomorphic .ts files, not .tsx.",
          );
        }
      },
      ImportDeclaration(node) {
        checkSpecifier(node.source, node.source?.value, { isTypeOnly: isTypeOnlyImport(node) });
      },
      ExportNamedDeclaration(node) {
        if (node.source) {
          checkSpecifier(node.source, node.source.value, { isTypeOnly: isTypeOnlyExport(node) });
        }
      },
      ExportAllDeclaration(node) {
        if (node.source) {
          checkSpecifier(node.source, node.source.value, {
            isTypeOnly: node.exportKind === "type",
          });
        }
      },
      ImportExpression(node) {
        if (node.source?.type === "Literal" && typeof node.source.value === "string") {
          checkSpecifier(node.source, node.source.value, { isTypeOnly: false });
        }
      },
    };
  },
};
