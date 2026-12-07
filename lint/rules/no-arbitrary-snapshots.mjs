function toPosix(filePath) {
  return filePath.replaceAll("\\", "/");
}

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

function isProbeExpr(node, probeVars) {
  const expr = unwrapExpr(node);
  if (!expr) return false;
  if (expr.type === "Identifier" && probeVars.has(expr.name)) return true;
  if (isRenderWithProbeCall(expr)) return true;
  return false;
}

function isMeasureOrMountedExpr(node, probeVars) {
  const expr = unwrapExpr(node);
  if (!expr) return false;
  if (
    expr.type === "CallExpression" &&
    expr.callee?.type === "MemberExpression" &&
    !expr.callee.computed &&
    expr.callee.property?.type === "Identifier" &&
    expr.callee.property.name === "measure"
  ) {
    return isProbeExpr(expr.callee.object, probeVars);
  }
  if (
    expr.type === "MemberExpression" &&
    !expr.computed &&
    expr.property?.type === "Identifier" &&
    expr.property.name === "mounted"
  ) {
    return isProbeExpr(expr.object, probeVars);
  }
  return false;
}

function isHelperTakingProbeCall(node, probeVars) {
  const expr = unwrapExpr(node);
  if (expr?.type !== "CallExpression" || expr.callee?.type !== "Identifier") return false;
  return expr.arguments.some((arg) => isProbeExpr(arg, probeVars));
}

function isProbeReportExpr(node, probeVars, reportVars) {
  const expr = unwrapExpr(node);
  if (!expr) return false;
  if (expr.type === "Identifier" && reportVars.has(expr.name)) return true;
  if (isMeasureOrMountedExpr(expr, probeVars)) return true;
  if (expr.type === "MemberExpression" && !expr.computed) {
    return isProbeReportExpr(expr.object, probeVars, reportVars);
  }
  if (expr.type === "CallExpression") {
    if (
      expr.callee?.type === "MemberExpression" &&
      !expr.callee.computed &&
      isProbeReportExpr(expr.callee.object, probeVars, reportVars)
    ) {
      return true;
    }
    if (expr.callee?.type === "Identifier") {
      return expr.arguments.some((arg) => isProbeReportExpr(arg, probeVars, reportVars));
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
    const filename = toPosix(context.filename ?? context.getFilename?.() ?? "");
    const inRenderProbePackage = /(?:^|\/)packages\/render-probe\//.test(filename);
    let importsRenderProbe = false;
    const probeVars = new Set();
    const reportVars = new Set();
    const pendingBindings = [];
    const pendingInlineSnapshots = [];
    const probeTypeNames = new Set(["Probe"]);
    const reportTypeNames = new Set(["RenderReport"]);

    function recordParamTypes(params) {
      for (const param of params ?? []) {
        const id = param.type === "AssignmentPattern" ? param.left : param;
        if (id?.type !== "Identifier") continue;
        if (isNamedType(id.typeAnnotation, reportTypeNames)) {
          reportVars.add(id.name);
        } else if (isNamedType(id.typeAnnotation, probeTypeNames)) {
          probeVars.add(id.name);
        }
      }
    }

    function recordBinding(name, rhs) {
      if (isRenderWithProbeCall(rhs)) {
        probeVars.add(name);
      } else if (rhs) {
        pendingBindings.push({ name, rhs });
      }
    }

    return {
      ImportDeclaration(node) {
        if (node.source?.value === "@weng-lab/render-probe") importsRenderProbe = true;
      },
      FunctionDeclaration(node) {
        recordParamTypes(node.params);
      },
      FunctionExpression(node) {
        recordParamTypes(node.params);
      },
      ArrowFunctionExpression(node) {
        recordParamTypes(node.params);
      },
      VariableDeclarator(node) {
        if (node.id?.type === "Identifier") {
          if (isNamedType(node.id.typeAnnotation, probeTypeNames)) probeVars.add(node.id.name);
          if (isNamedType(node.id.typeAnnotation, reportTypeNames)) reportVars.add(node.id.name);
          recordBinding(node.id.name, node.init);
        }
      },
      AssignmentExpression(node) {
        if (node.left?.type === "Identifier") {
          recordBinding(node.left.name, node.right);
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
          pendingInlineSnapshots.push(node);
        } else if (method === "toMatchFileSnapshot") {
          const targetArg = node.arguments[0];
          if (!endsWithSvgLiteral(targetArg)) {
            context.report({ node: targetArg ?? callee.property, messageId: "fileMustBeSvg" });
          }
        }
      },
      "Program:exit"() {
        if (inRenderProbePackage) return;
        for (const { name, rhs } of pendingBindings) {
          if (isMeasureOrMountedExpr(rhs, probeVars) || isHelperTakingProbeCall(rhs, probeVars)) {
            reportVars.add(name);
          }
        }
        for (const callNode of pendingInlineSnapshots) {
          const target = expectTarget(callNode);
          if (!importsRenderProbe || !isProbeReportExpr(target, probeVars, reportVars)) {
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
