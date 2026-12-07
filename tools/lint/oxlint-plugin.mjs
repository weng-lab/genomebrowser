/**
 * Repository rules that Oxlint's built-in rules cannot express. Each message states the fix.
 */

import { existsSync } from "node:fs";
import { dirname, isAbsolute, posix, resolve } from "node:path";

const isFunction = (node) =>
  node?.type === "ArrowFunctionExpression" || node?.type === "FunctionExpression";

const noOwnSourceMock = {
  meta: {
    type: "problem",
    docs: { description: "Keep a test's own package code real instead of mocking it." },
    messages: {
      ownSource:
        "Do not mock this package's own module {{path}}. Drive the behavior through the interface consumers use, and mock only at a boundary outside the behavior under test, such as another package or a remote service.",
    },
  },
  create(context) {
    return {
      CallExpression(node) {
        const { callee } = node;
        if (
          callee.type !== "MemberExpression" ||
          callee.object.type !== "Identifier" ||
          callee.object.name !== "vi" ||
          callee.property.type !== "Identifier" ||
          !["mock", "doMock"].includes(callee.property.name)
        ) {
          return;
        }
        const [path] = node.arguments;
        if (
          path?.type === "Literal" &&
          typeof path.value === "string" &&
          /^[./]/.test(path.value)
        ) {
          context.report({ node: path, messageId: "ownSource", data: { path: path.value } });
        }
      },
    };
  },
};

const storeHookName = {
  meta: {
    type: "problem",
    docs: { description: "Name Zustand stores that are called as hooks use*." },
    messages: {
      name: "{{name}} is called as a hook. Name the store use{{suggested}} so React tooling and the compiler treat it as one.",
    },
  },
  create(context) {
    return {
      CallExpression(node) {
        const { callee } = node;
        if (
          callee.type === "Identifier" &&
          /Store$/.test(callee.name) &&
          !/^(?:use|create)[A-Z]/.test(callee.name) &&
          isFunction(node.arguments[0])
        ) {
          const suggested = callee.name[0].toUpperCase() + callee.name.slice(1);
          context.report({
            node: callee,
            messageId: "name",
            data: { name: callee.name, suggested },
          });
        }
      },
    };
  },
};

/**
 * Allowed cross-feature dependencies in `apps/web/features/**`.
 * Unlisted features default to `[]` (no cross-feature dependencies allowed).
 * Must remain strictly acyclic; tested in `tools/lint/policy.test.mjs`.
 */
export const allowedFeatureDeps = {
  sessions: ["browser", "account"],
  mcp: ["sessions", "account"],
  agent: ["mcp", "sessions", "account"],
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
  if (!filename || filename === "<input>") return null;
  const cwd = context.cwd ?? context.getCwd?.() ?? process.cwd();
  const abs = isAbsolute(filename) ? filename : resolve(cwd, filename);
  const absPosix = toPosix(abs);
  const marker = "/apps/web/";
  const index = absPosix.lastIndexOf(marker);
  if (index === -1) return null;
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
  if (top === "agent") return { layer: "agent" };
  if (top === "app") return { layer: "app", isApi: parts[1] === "api" };
  if (rest === "server.ts" || (isTarget && rest === "server")) {
    return { layer: "server-entry" };
  }
  if (rest === "proxy.ts" || (isTarget && rest === "proxy")) {
    return { layer: "proxy" };
  }
  if (top === "scripts") return { layer: "scripts" };
  if (rest === "drizzle.config.ts") return { layer: "drizzle-config" };
  return { layer: "other" };
}

function canUseDatabase(info) {
  return (
    (info.layer === "platform" && info.isServer) ||
    (info.layer === "feature" && info.isServer) ||
    info.layer === "server-entry" ||
    info.layer === "scripts" ||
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
    (info.layer === "app" && info.isApi) ||
    info.layer === "scripts"
  );
}

function canUseFeatureServer(info) {
  return (
    (info.layer === "feature" && info.isServer) ||
    info.layer === "server-entry" ||
    info.layer === "proxy" ||
    (info.layer === "app" && info.isApi) ||
    info.layer === "agent" ||
    info.layer === "scripts"
  );
}

function isTypeOnlyImport(node) {
  if (node.importKind === "type") return true;
  return (
    Array.isArray(node.specifiers) &&
    node.specifiers.length > 0 &&
    node.specifiers.every((specifier) => specifier.importKind === "type")
  );
}

function isTypeOnlyExport(node) {
  if (node.exportKind === "type") return true;
  return (
    Array.isArray(node.specifiers) &&
    node.specifiers.length > 0 &&
    node.specifiers.every((specifier) => specifier.exportKind === "type")
  );
}

function resolvesToTsxModule(fromAbs, spec) {
  if (/\.[cm]?[jt]sx$/i.test(spec)) return true;
  if (!fromAbs || !spec.startsWith(".")) return false;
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

const importBoundaries = {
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
    if (!paths || isTestFile(paths.rel)) return {};

    const { abs: fromAbs, rel: fromRel } = paths;
    const from = webLayer(fromRel);

    function report(node, message) {
      context.report({ node, messageId: "violation", data: { message } });
    }

    function checkSpecifier(node, spec, { isTypeOnly = false } = {}) {
      if (typeof spec !== "string") return;

      // 1. Database and Redis driver placement across apps/web
      if (matchesAnyPackage(spec, DB_PACKAGES) && !canUseDatabase(from)) {
        const message =
          from.layer === "agent"
            ? "Database access belongs in Next.js feature server modules, not Eve agent files."
            : "Database access belongs in platform/server, feature server modules, apps/web/server.ts, or scripts.";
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
          "Platform server modules may only be imported from server modules, Eve agent code, API routes, apps/web/server.ts, or scripts.",
        );
        return;
      }

      if (target?.layer === "feature" && target.isServer && !canUseFeatureServer(from)) {
        report(
          node,
          "Feature server modules may only be imported from server modules, Eve agent code, API routes, apps/web/server.ts, apps/web/proxy.ts, or scripts.",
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

function isStringLiteralKey(node) {
  let current = node;
  while (
    current &&
    (current.type === "ParenthesizedExpression" ||
      current.type === "TSAsExpression" ||
      current.type === "TSTypeAssertion" ||
      current.type === "TSSatisfiesExpression" ||
      current.type === "TSNonNullExpression")
  ) {
    current = current.expression;
  }
  if (current?.type === "Literal" && typeof current.value === "string") return true;
  return (
    current?.type === "TemplateLiteral" &&
    current.expressions.length === 0 &&
    current.quasis.length === 1
  );
}

const noDynamicIn = {
  meta: {
    type: "problem",
    docs: {
      description:
        "Dynamic in checks are true for inherited names such as constructor and toString.",
    },
    messages: {
      dynamic:
        'Do not test a dynamic key with the in operator. It is true for inherited names such as "constructor" and "toString". Use Object.hasOwn(record, key). A string literal is fine for narrowing a union.',
    },
  },
  create(context) {
    return {
      BinaryExpression(node) {
        if (node.operator !== "in" || isStringLiteralKey(node.left)) return;
        context.report({ node, messageId: "dynamic" });
      },
    };
  },
};

const UNBOUNDED_BODY_METHODS = new Set([
  "json",
  "text",
  "arrayBuffer",
  "bytes",
  "blob",
  "formData",
]);

function typeAnnotationNames(typeNode) {
  if (!typeNode) return [];
  if (typeNode.type === "TSTypeAnnotation") return typeAnnotationNames(typeNode.typeAnnotation);
  if (typeNode.type === "TSTypeReference") {
    const { typeName } = typeNode;
    if (typeName?.type === "Identifier") return [typeName.name];
    if (typeName?.type === "TSQualifiedName" && typeName.right?.type === "Identifier") {
      return [typeName.right.name];
    }
  }
  if (typeNode.type === "TSUnionType" || typeNode.type === "TSIntersectionType") {
    return typeNode.types.flatMap(typeAnnotationNames);
  }
  return [];
}

function bindingKindFromType(typeNode) {
  const names = typeAnnotationNames(typeNode);
  if (names.some((name) => name === "Request" || name === "NextRequest")) return "request";
  if (names.some((name) => name === "Response" || name === "NextResponse")) return "response";
  return null;
}

function unwrapTrivialExpression(node) {
  let current = node;
  while (
    current &&
    (current.type === "ParenthesizedExpression" ||
      current.type === "TSNonNullExpression" ||
      current.type === "TSSatisfiesExpression" ||
      current.type === "ChainExpression")
  ) {
    current = current.expression;
  }
  return current;
}

const noUnboundedRequestBody = {
  meta: {
    type: "problem",
    docs: {
      description:
        "Require incoming Request bodies in apps/web server handlers to be read with a byte limit.",
    },
    messages: {
      unbounded:
        "Do not read an incoming Request body with .{{method}}(), which buffers unbounded memory on chunked requests. Use readJsonBody from apps/web/platform/server/readJsonBody.ts, or stream and bound bytes via request.body.getReader().",
    },
  },
  create(context) {
    const scopes = [new Map()];
    const currentScope = () => scopes[scopes.length - 1];
    const lookup = (name) => {
      for (let i = scopes.length - 1; i >= 0; i -= 1) {
        if (scopes[i].has(name)) return scopes[i].get(name);
      }
      return null;
    };

    const recordPattern = (pattern, initKind = null) => {
      if (!pattern) return;
      if (pattern.type === "Identifier") {
        const kind = bindingKindFromType(pattern.typeAnnotation) ?? initKind;
        currentScope().set(pattern.name, kind);
      } else if (pattern.type === "AssignmentPattern") {
        recordPattern(pattern.left, initKind);
      } else if (pattern.type === "RestElement") {
        recordPattern(pattern.argument, null);
      } else if (pattern.type === "ObjectPattern") {
        for (const prop of pattern.properties) {
          if (prop.type === "RestElement") recordPattern(prop.argument, null);
          else recordPattern(prop.value, null);
        }
      } else if (pattern.type === "ArrayPattern") {
        for (const elem of pattern.elements) recordPattern(elem, null);
      }
    };

    const enterFunction = (node) => {
      scopes.push(new Map());
      for (const param of node.params) recordPattern(param);
    };
    const exitScope = () => {
      scopes.pop();
    };

    const isWrappedRequestBodyResponse = (node) => {
      if (
        node?.type !== "NewExpression" ||
        node.callee?.type !== "Identifier" ||
        (node.callee.name !== "Response" && node.callee.name !== "NextResponse")
      ) {
        return false;
      }
      const arg = unwrapTrivialExpression(node.arguments?.[0]);
      return expressionKind(arg) === "request-body";
    };

    const expressionKind = (node) => {
      let current = unwrapTrivialExpression(node);
      while (current) {
        if (current.type === "AwaitExpression") {
          current = unwrapTrivialExpression(current.argument);
          continue;
        }
        if (current.type === "TSAsExpression" || current.type === "TSTypeAssertion") {
          const annotated = bindingKindFromType(current.typeAnnotation);
          if (annotated) return annotated;
          current = unwrapTrivialExpression(current.expression);
          continue;
        }
        if (
          current.type === "CallExpression" &&
          current.callee?.type === "MemberExpression" &&
          !current.callee.computed &&
          current.callee.property?.type === "Identifier" &&
          current.callee.property.name === "clone"
        ) {
          current = unwrapTrivialExpression(current.callee.object);
          continue;
        }
        break;
      }
      if (!current) return null;
      if (isWrappedRequestBodyResponse(current)) return "request";
      if (current.type === "NewExpression" && current.callee?.type === "Identifier") {
        if (current.callee.name === "Request" || current.callee.name === "NextRequest") {
          return "request";
        }
        if (current.callee.name === "Response" || current.callee.name === "NextResponse") {
          return "response";
        }
      }
      if (current.type === "CallExpression") {
        const { callee } = current;
        if (
          (callee.type === "Identifier" && callee.name === "fetch") ||
          (callee.type === "MemberExpression" &&
            !callee.computed &&
            callee.property?.type === "Identifier" &&
            callee.property.name === "fetch")
        ) {
          return "response";
        }
      }
      if (current.type === "Identifier") {
        const kind = lookup(current.name);
        if (kind) return kind;
        return current.name === "request" || current.name === "req" ? "request" : null;
      }
      if (
        current.type === "MemberExpression" &&
        !current.computed &&
        current.property?.type === "Identifier" &&
        (current.property.name === "request" || current.property.name === "req")
      ) {
        return "request";
      }
      if (
        current.type === "MemberExpression" &&
        !current.computed &&
        current.property?.type === "Identifier" &&
        current.property.name === "body" &&
        expressionKind(current.object) === "request"
      ) {
        return "request-body";
      }
      return null;
    };

    return {
      FunctionDeclaration: enterFunction,
      "FunctionDeclaration:exit": exitScope,
      FunctionExpression: enterFunction,
      "FunctionExpression:exit": exitScope,
      ArrowFunctionExpression: enterFunction,
      "ArrowFunctionExpression:exit": exitScope,
      BlockStatement() {
        scopes.push(new Map());
      },
      "BlockStatement:exit": exitScope,
      VariableDeclarator(node) {
        recordPattern(node.id, expressionKind(node.init));
      },
      CallExpression(node) {
        const { callee } = node;
        if (
          callee.type !== "MemberExpression" ||
          callee.computed ||
          callee.property?.type !== "Identifier" ||
          !UNBOUNDED_BODY_METHODS.has(callee.property.name)
        ) {
          return;
        }
        if (expressionKind(callee.object) === "request") {
          context.report({
            node,
            messageId: "unbounded",
            data: { method: callee.property.name },
          });
        }
      },
    };
  },
};

export default {
  meta: { name: "genomebrowser" },
  rules: {
    "no-own-source-mock": noOwnSourceMock,
    "store-hook-name": storeHookName,
    "import-boundaries": importBoundaries,
    "no-dynamic-in": noDynamicIn,
    "no-unbounded-request-body": noUnboundedRequestBody,
  },
};
