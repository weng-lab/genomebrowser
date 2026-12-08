const REPORT_METHODS = new Set(["pick", "only", "omit"]);
const REPORT_PROPERTIES = new Set(["counts"]);
const PROBE_TYPES = new Set(["Probe"]);
const REPORT_TYPES = new Set(["RenderReport"]);

function unwrapExpr(node) {
  let current = node;
  while (current) {
    if (
      current.type === "AwaitExpression" ||
      current.type === "ChainExpression" ||
      current.type === "TSNonNullExpression" ||
      current.type === "TSAsExpression" ||
      current.type === "TSSatisfiesExpression" ||
      current.type === "ParenthesizedExpression"
    ) {
      current = current.expression ?? current.argument;
      continue;
    }
    break;
  }
  return current;
}

function endsWithSvgLiteral(node) {
  const expr = unwrapExpr(node);
  if (!expr) return false;
  if (expr.type === "Literal" && typeof expr.value === "string") {
    return expr.value.endsWith(".svg");
  }
  if (expr.type === "TemplateLiteral" && expr.quasis.length > 0) {
    const tail = expr.quasis[expr.quasis.length - 1];
    const text = tail.value?.cooked ?? tail.value?.raw ?? "";
    return text.endsWith(".svg");
  }
  return false;
}

function isNamedType(typeAnnotation, names) {
  const inner = typeAnnotation?.typeAnnotation ?? typeAnnotation;
  if (!inner) return false;
  if (inner.type === "TSTypeReference") {
    return inner.typeName?.type === "Identifier" && names.has(inner.typeName.name);
  }
  if (inner.type === "TSUnionType") {
    return inner.types.some((member) => isNamedType(member, names));
  }
  return false;
}

function findVariable(scope, name) {
  for (let current = scope; current; current = current.upper) {
    const variable = current.set?.get(name);
    if (variable) return variable;
  }
  return null;
}

function isRenderWithProbeCall(node) {
  const expr = unwrapExpr(node);
  return (
    expr?.type === "CallExpression" &&
    expr.callee?.type === "Identifier" &&
    expr.callee.name === "renderWithProbe"
  );
}

function getFunctionNode(variable) {
  for (const def of variable.defs) {
    if (def.type === "FunctionName" && def.node) return def.node;
    if (def.type === "Variable" && def.node?.init) {
      const init = unwrapExpr(def.node.init);
      if (init?.type === "ArrowFunctionExpression" || init?.type === "FunctionExpression") {
        return init;
      }
    }
  }
  return null;
}

function collectReturnExpressions(fnNode) {
  if (!fnNode?.body) return [];
  if (fnNode.type === "ArrowFunctionExpression" && fnNode.body.type !== "BlockStatement") {
    return [fnNode.body];
  }
  const results = [];
  const stack = [fnNode.body];
  while (stack.length > 0) {
    const node = stack.pop();
    if (!node || typeof node !== "object") continue;
    if (
      node !== fnNode &&
      (node.type === "FunctionDeclaration" ||
        node.type === "FunctionExpression" ||
        node.type === "ArrowFunctionExpression")
    ) {
      continue;
    }
    if (node.type === "ReturnStatement") {
      results.push(node.argument ?? null);
      continue;
    }
    for (const [key, value] of Object.entries(node)) {
      if (key === "parent" || !value) continue;
      if (Array.isArray(value)) {
        for (const item of value) {
          if (item && typeof item.type === "string") stack.push(item);
        }
      } else if (typeof value.type === "string") {
        stack.push(value);
      }
    }
  }
  return results;
}

function findDestructuredPropKey(pattern, idNode) {
  if (pattern?.type !== "ObjectPattern") return null;
  for (const prop of pattern.properties) {
    if (prop.type !== "Property" || prop.computed || prop.key?.type !== "Identifier") continue;
    const local = prop.value?.type === "AssignmentPattern" ? prop.value.left : prop.value;
    if (local === idNode) return prop.key.name;
  }
  return null;
}

export const noArbitrarySnapshots = {
  meta: {
    type: "problem",
    docs: {
      description:
        "Allow only .svg file snapshots and @weng-lab/render-probe inline snapshots; reject React tree, store, or geometry snapshots.",
    },
    messages: {
      noMatchSnapshot:
        "Do not use toMatchSnapshot() for React trees, store state, or geometry. Assert observable behavior directly, or use toMatchFileSnapshot('...svg') for track SVG output.",
      inlineRequiresRenderProbe:
        "toMatchInlineSnapshot() is reserved for @weng-lab/render-probe render reports. Pass a probe report (for example report.pick(...)) or assert observable values directly.",
      fileMustBeSvg:
        "toMatchFileSnapshot() is reserved for static .svg track render snapshots. Pass a literal path ending in '.svg' or use an explicit assertion for non-SVG outputs.",
    },
  },
  create(context) {
    const { sourceCode } = context;
    let importsRenderProbe = false;
    const pendingInlineSnapshots = [];

    function resolveIdentifier(idNode) {
      if (idNode?.type !== "Identifier") return null;
      return findVariable(sourceCode.getScope(idNode), idNode.name);
    }

    function isProbeVariable(variable, seen = new Set()) {
      if (!variable || seen.has(variable)) return false;
      seen.add(variable);

      for (const def of variable.defs) {
        if (isNamedType(def.name?.typeAnnotation, PROBE_TYPES)) return true;
        if (def.type === "Variable" && def.node?.init) {
          if (def.node.id === def.name && isProbeExpr(def.node.init, seen)) return true;
          const propKey = findDestructuredPropKey(def.node.id, def.name);
          if (propKey && isProbeObjectPropExpr(def.node.init, propKey, seen)) return true;
        }
      }
      for (const ref of variable.references) {
        if (ref.isWrite?.() && ref.writeExpr && isProbeExpr(ref.writeExpr, seen)) return true;
      }
      return false;
    }

    function isProbeObjectPropExpr(node, propKey, seen) {
      const expr = unwrapExpr(node);
      if (expr?.type !== "CallExpression" || expr.callee?.type !== "Identifier") return false;
      const fnNode = getFunctionNode(resolveIdentifier(expr.callee));
      const returns = collectReturnExpressions(fnNode);
      if (returns.length === 0) return false;
      return returns.every((ret) => {
        const obj = unwrapExpr(ret);
        if (obj?.type !== "ObjectExpression") return false;
        return obj.properties.some(
          (prop) =>
            prop.type === "Property" &&
            !prop.computed &&
            prop.key?.type === "Identifier" &&
            prop.key.name === propKey &&
            isProbeExpr(prop.value, seen),
        );
      });
    }

    function isProbeExpr(node, seen = new Set()) {
      const expr = unwrapExpr(node);
      if (!expr) return false;
      if (isRenderWithProbeCall(expr)) return true;
      if (expr.type === "Identifier") return isProbeVariable(resolveIdentifier(expr), seen);
      if (expr.type === "CallExpression" && expr.callee?.type === "Identifier") {
        const fnVar = resolveIdentifier(expr.callee);
        if (!fnVar || seen.has(fnVar)) return false;
        const fnNode = getFunctionNode(fnVar);
        const returns = collectReturnExpressions(fnNode);
        if (returns.length === 0) return false;
        const nextSeen = new Set(seen);
        nextSeen.add(fnVar);
        return returns.every((ret) => isProbeExpr(ret, nextSeen));
      }
      return false;
    }

    function isMeasureOrMountedExpr(node, seen) {
      const expr = unwrapExpr(node);
      if (!expr) return false;
      if (
        expr.type === "CallExpression" &&
        expr.callee?.type === "MemberExpression" &&
        !expr.callee.computed &&
        expr.callee.property?.type === "Identifier" &&
        expr.callee.property.name === "measure"
      ) {
        return isProbeExpr(expr.callee.object, seen);
      }
      if (
        expr.type === "MemberExpression" &&
        !expr.computed &&
        expr.property?.type === "Identifier" &&
        expr.property.name === "mounted"
      ) {
        return isProbeExpr(expr.object, seen);
      }
      return false;
    }

    function isReportVariable(variable, seen = new Set()) {
      if (!variable || seen.has(variable)) return false;
      seen.add(variable);

      for (const def of variable.defs) {
        if (isNamedType(def.name?.typeAnnotation, REPORT_TYPES)) return true;
        if (def.type === "Variable" && def.node?.id === def.name && def.node.init) {
          if (isReportExpr(def.node.init, seen)) return true;
        }
      }
      for (const ref of variable.references) {
        if (ref.isWrite?.() && ref.writeExpr && isReportExpr(ref.writeExpr, seen)) return true;
      }
      return false;
    }

    function isReportExpr(node, seen = new Set()) {
      const expr = unwrapExpr(node);
      if (!expr) return false;
      if (isMeasureOrMountedExpr(expr, seen)) return true;
      if (expr.type === "Identifier") return isReportVariable(resolveIdentifier(expr), seen);
      if (
        expr.type === "MemberExpression" &&
        !expr.computed &&
        expr.property?.type === "Identifier" &&
        REPORT_PROPERTIES.has(expr.property.name)
      ) {
        return isReportExpr(expr.object, seen);
      }
      if (expr.type === "CallExpression") {
        if (
          expr.callee?.type === "MemberExpression" &&
          !expr.callee.computed &&
          expr.callee.property?.type === "Identifier" &&
          REPORT_METHODS.has(expr.callee.property.name)
        ) {
          return isReportExpr(expr.callee.object, seen);
        }
        if (expr.callee?.type === "Identifier") {
          const fnVar = resolveIdentifier(expr.callee);
          if (!fnVar || seen.has(fnVar)) return false;
          const fnNode = getFunctionNode(fnVar);
          const returns = collectReturnExpressions(fnNode);
          if (returns.length === 0) return false;
          const nextSeen = new Set(seen);
          nextSeen.add(fnVar);
          return returns.every((ret) => isReportExpr(ret, nextSeen));
        }
      }
      return false;
    }

    function expectTarget(callNode) {
      const receiver = unwrapExpr(callNode.callee?.object);
      if (
        receiver?.type === "CallExpression" &&
        receiver.callee?.type === "Identifier" &&
        receiver.callee.name === "expect"
      ) {
        return receiver.arguments[0] ?? null;
      }
      return null;
    }

    return {
      ImportDeclaration(node) {
        if (node.source?.value === "@weng-lab/render-probe") importsRenderProbe = true;
      },
      CallExpression(node) {
        const { callee } = node;
        if (
          callee.type !== "MemberExpression" ||
          callee.computed ||
          callee.property?.type !== "Identifier"
        ) {
          return;
        }
        const method = callee.property.name;
        if (method === "toMatchSnapshot") {
          context.report({ node: callee.property, messageId: "noMatchSnapshot" });
        } else if (method === "toMatchInlineSnapshot") {
          pendingInlineSnapshots.push(node);
        } else if (method === "toMatchFileSnapshot") {
          const targetArg = node.arguments[0];
          if (!endsWithSvgLiteral(targetArg)) {
            context.report({ node: targetArg ?? callee.property, messageId: "fileMustBeSvg" });
          }
        }
      },
      "Program:exit"() {
        for (const callNode of pendingInlineSnapshots) {
          if (!importsRenderProbe || !isReportExpr(expectTarget(callNode))) {
            context.report({
              node: callNode.callee.property,
              messageId: "inlineRequiresRenderProbe",
            });
          }
        }
      },
    };
  },
};
