const REPORT_METHODS = new Set(["pick", "only", "omit"]);
const REPORT_PROPERTIES = new Set(["counts"]);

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

function isRenderWithProbeCall(node) {
  const expr = unwrapExpr(node);
  return (
    expr?.type === "CallExpression" &&
    expr.callee?.type === "Identifier" &&
    expr.callee.name === "renderWithProbe"
  );
}

function resolveScope(scope, name) {
  for (let current = scope; current; current = current.parent) {
    if (current.vars.has(name)) return current;
  }
  return null;
}

function lookupKind(scope, name) {
  return resolveScope(scope, name)?.vars.get(name) ?? null;
}

function nearestVarScope(scope) {
  for (let current = scope; current; current = current.parent) {
    if (current.kind === "function" || current.kind === "program") return current;
  }
  return scope;
}

function isProbeExpr(node, scope) {
  const expr = unwrapExpr(node);
  if (!expr) return false;
  if (expr.type === "Identifier") return lookupKind(scope, expr.name) === "probe";
  return isRenderWithProbeCall(expr);
}

function isMeasureOrMountedExpr(node, scope) {
  const expr = unwrapExpr(node);
  if (!expr) return false;
  if (
    expr.type === "CallExpression" &&
    expr.callee?.type === "MemberExpression" &&
    !expr.callee.computed &&
    expr.callee.property?.type === "Identifier" &&
    expr.callee.property.name === "measure"
  ) {
    return isProbeExpr(expr.callee.object, scope);
  }
  if (
    expr.type === "MemberExpression" &&
    !expr.computed &&
    expr.property?.type === "Identifier" &&
    expr.property.name === "mounted"
  ) {
    return isProbeExpr(expr.object, scope);
  }
  return false;
}

function isProbeReportExpr(node, scope, reportReturnFns) {
  const expr = unwrapExpr(node);
  if (!expr) return false;
  if (expr.type === "Identifier") return lookupKind(scope, expr.name) === "report";
  if (isMeasureOrMountedExpr(expr, scope)) return true;
  if (
    expr.type === "MemberExpression" &&
    !expr.computed &&
    expr.property?.type === "Identifier" &&
    REPORT_PROPERTIES.has(expr.property.name)
  ) {
    return isProbeReportExpr(expr.object, scope, reportReturnFns);
  }
  if (expr.type === "CallExpression") {
    if (
      expr.callee?.type === "MemberExpression" &&
      !expr.callee.computed &&
      expr.callee.property?.type === "Identifier" &&
      REPORT_METHODS.has(expr.callee.property.name)
    ) {
      return isProbeReportExpr(expr.callee.object, scope, reportReturnFns);
    }
    if (expr.callee?.type === "Identifier" && reportReturnFns?.has(expr.callee.name)) {
      return true;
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

function collectPatternIdentifiers(pattern, out = []) {
  if (!pattern) return out;
  if (pattern.type === "Identifier") {
    out.push(pattern);
  } else if (pattern.type === "AssignmentPattern") {
    collectPatternIdentifiers(pattern.left, out);
  } else if (pattern.type === "RestElement") {
    collectPatternIdentifiers(pattern.argument, out);
  } else if (pattern.type === "ArrayPattern") {
    for (const element of pattern.elements) collectPatternIdentifiers(element, out);
  } else if (pattern.type === "ObjectPattern") {
    for (const prop of pattern.properties) {
      collectPatternIdentifiers(prop.type === "RestElement" ? prop.argument : prop.value, out);
    }
  }
  return out;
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
    let importsRenderProbe = false;
    let currentScope = { parent: null, kind: "program", vars: new Map() };
    const functionStack = [];
    const returnsByFn = new Map();
    const pendingBindings = [];
    const pendingDestructurings = [];
    const pendingInlineSnapshots = [];
    const probeTypeNames = new Set(["Probe"]);
    const reportTypeNames = new Set(["RenderReport"]);

    function pushScope(kind) {
      currentScope = { parent: currentScope, kind, vars: new Map() };
    }

    function popScope() {
      if (currentScope.parent) currentScope = currentScope.parent;
    }

    function declareIn(scope, name, kind) {
      const existing = scope.vars.get(name);
      if (existing === undefined || existing === "unknown" || kind !== "unknown") {
        scope.vars.set(name, kind);
      }
    }

    function recordReturn(fnName, scope, argument) {
      if (!returnsByFn.has(fnName)) returnsByFn.set(fnName, []);
      returnsByFn.get(fnName).push({ scope, argument });
    }

    function enterFunction(node) {
      let fnName = node.id?.name ?? null;
      if (
        !fnName &&
        node.parent?.type === "VariableDeclarator" &&
        node.parent.id?.type === "Identifier"
      ) {
        fnName = node.parent.id.name;
      }
      functionStack.push(fnName);
      pushScope("function");
      for (const param of node.params ?? []) {
        const direct = param.type === "AssignmentPattern" ? param.left : param;
        if (direct?.type === "Identifier") {
          const kind = isNamedType(direct.typeAnnotation, reportTypeNames)
            ? "report"
            : isNamedType(direct.typeAnnotation, probeTypeNames)
              ? "probe"
              : "unknown";
          declareIn(currentScope, direct.name, kind);
        } else {
          for (const id of collectPatternIdentifiers(param)) {
            declareIn(currentScope, id.name, "unknown");
          }
        }
      }
      if (
        fnName &&
        node.type === "ArrowFunctionExpression" &&
        node.body &&
        node.body.type !== "BlockStatement"
      ) {
        recordReturn(fnName, currentScope, node.body);
      }
    }

    function exitFunction() {
      functionStack.pop();
      popScope();
    }

    return {
      ImportDeclaration(node) {
        if (node.source?.value === "@weng-lab/render-probe") importsRenderProbe = true;
      },
      FunctionDeclaration: enterFunction,
      "FunctionDeclaration:exit": exitFunction,
      FunctionExpression: enterFunction,
      "FunctionExpression:exit": exitFunction,
      ArrowFunctionExpression: enterFunction,
      "ArrowFunctionExpression:exit": exitFunction,
      ReturnStatement(node) {
        const fnName = functionStack.at(-1);
        if (fnName) recordReturn(fnName, currentScope, node.argument ?? null);
      },
      BlockStatement() {
        pushScope("block");
      },
      "BlockStatement:exit": popScope,
      ForStatement() {
        pushScope("block");
      },
      "ForStatement:exit": popScope,
      ForInStatement() {
        pushScope("block");
      },
      "ForInStatement:exit": popScope,
      ForOfStatement() {
        pushScope("block");
      },
      "ForOfStatement:exit": popScope,
      CatchClause(node) {
        pushScope("block");
        for (const id of collectPatternIdentifiers(node.param)) {
          declareIn(currentScope, id.name, "unknown");
        }
      },
      "CatchClause:exit": popScope,
      VariableDeclaration(node) {
        const targetScope = node.kind === "var" ? nearestVarScope(currentScope) : currentScope;
        for (const decl of node.declarations) {
          if (decl.id?.type === "Identifier") {
            const kind = isNamedType(decl.id.typeAnnotation, reportTypeNames)
              ? "report"
              : isNamedType(decl.id.typeAnnotation, probeTypeNames)
                ? "probe"
                : "unknown";
            declareIn(targetScope, decl.id.name, kind);
            if (decl.init) {
              pendingBindings.push({
                scope: currentScope,
                targetScope,
                name: decl.id.name,
                rhs: decl.init,
                isAssign: false,
              });
            }
          } else {
            for (const id of collectPatternIdentifiers(decl.id)) {
              declareIn(targetScope, id.name, "unknown");
            }
            if (decl.id?.type === "ObjectPattern" && decl.init) {
              pendingDestructurings.push({
                pattern: decl.id,
                targetScope,
                rhs: decl.init,
              });
            }
          }
        }
      },
      AssignmentExpression(node) {
        if (node.left?.type === "Identifier") {
          pendingBindings.push({
            scope: currentScope,
            targetScope: null,
            name: node.left.name,
            rhs: node.right,
            isAssign: true,
          });
        }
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
          pendingInlineSnapshots.push({ callNode: node, scope: currentScope });
        } else if (method === "toMatchFileSnapshot") {
          const targetArg = node.arguments[0];
          if (!endsWithSvgLiteral(targetArg)) {
            context.report({ node: targetArg ?? callee.property, messageId: "fileMustBeSvg" });
          }
        }
      },
      "Program:exit"() {
        for (const binding of pendingBindings) {
          if (!isRenderWithProbeCall(binding.rhs)) continue;
          const dest = binding.isAssign
            ? (resolveScope(binding.scope, binding.name) ?? binding.scope)
            : binding.targetScope;
          declareIn(dest, binding.name, "probe");
        }
        const probeReturnFns = new Set();
        const probeObjectReturnProps = new Map();
        for (const [fnName, entries] of returnsByFn) {
          if (entries.every(({ scope, argument }) => isProbeExpr(argument, scope))) {
            probeReturnFns.add(fnName);
            continue;
          }
          for (const { scope, argument } of entries) {
            const expr = unwrapExpr(argument);
            if (expr?.type !== "ObjectExpression") continue;
            for (const prop of expr.properties) {
              if (prop.type !== "Property" || prop.computed || prop.key?.type !== "Identifier") {
                continue;
              }
              if (isProbeExpr(prop.value, scope)) {
                if (!probeObjectReturnProps.has(fnName)) {
                  probeObjectReturnProps.set(fnName, new Set());
                }
                probeObjectReturnProps.get(fnName).add(prop.key.name);
              }
            }
          }
        }
        for (const binding of pendingBindings) {
          const expr = unwrapExpr(binding.rhs);
          if (
            expr?.type === "CallExpression" &&
            expr.callee?.type === "Identifier" &&
            probeReturnFns.has(expr.callee.name)
          ) {
            const dest = binding.isAssign
              ? (resolveScope(binding.scope, binding.name) ?? binding.scope)
              : binding.targetScope;
            declareIn(dest, binding.name, "probe");
          }
        }
        for (const { pattern, targetScope, rhs } of pendingDestructurings) {
          const expr = unwrapExpr(rhs);
          if (expr?.type !== "CallExpression" || expr.callee?.type !== "Identifier") continue;
          const props = probeObjectReturnProps.get(expr.callee.name);
          if (!props) continue;
          for (const prop of pattern.properties) {
            if (prop.type !== "Property" || prop.computed || prop.key?.type !== "Identifier") {
              continue;
            }
            if (!props.has(prop.key.name)) continue;
            const local = prop.value?.type === "AssignmentPattern" ? prop.value.left : prop.value;
            if (local?.type === "Identifier") declareIn(targetScope, local.name, "probe");
          }
        }
        for (const binding of pendingBindings) {
          if (!isMeasureOrMountedExpr(binding.rhs, binding.scope)) continue;
          const dest = binding.isAssign
            ? (resolveScope(binding.scope, binding.name) ?? binding.scope)
            : binding.targetScope;
          declareIn(dest, binding.name, "report");
        }
        const reportReturnFns = new Set();
        for (const [fnName, entries] of returnsByFn) {
          if (entries.every(({ scope, argument }) => isProbeReportExpr(argument, scope))) {
            reportReturnFns.add(fnName);
          }
        }
        for (const binding of pendingBindings) {
          const expr = unwrapExpr(binding.rhs);
          if (
            expr?.type === "CallExpression" &&
            expr.callee?.type === "Identifier" &&
            reportReturnFns.has(expr.callee.name)
          ) {
            const dest = binding.isAssign
              ? (resolveScope(binding.scope, binding.name) ?? binding.scope)
              : binding.targetScope;
            declareIn(dest, binding.name, "report");
          }
        }
        for (const { callNode, scope } of pendingInlineSnapshots) {
          const target = expectTarget(callNode);
          if (!importsRenderProbe || !isProbeReportExpr(target, scope, reportReturnFns)) {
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
