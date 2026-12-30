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

export const noArbitrarySnapshots = {
  meta: {
    type: "problem",
    docs: {
      description: "Keep snapshots for track SVG output.",
    },
    messages: {
      noMatchSnapshot:
        "Do not use toMatchSnapshot() for React trees, store state, or geometry. Assert observable behavior directly, or use toMatchFileSnapshot('...svg') for track SVG output.",
      noInlineSnapshot:
        "Assert observable behavior directly. To investigate render counts, use pnpm renders.",
      fileMustBeSvg:
        "toMatchFileSnapshot() is reserved for static .svg track render snapshots. Pass a literal path ending in '.svg' or use an explicit assertion for non-SVG outputs.",
    },
  },
  create(context) {
    return {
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
          context.report({ node: callee.property, messageId: "noInlineSnapshot" });
        } else if (method === "toMatchFileSnapshot") {
          const targetArg = node.arguments[0];
          if (!endsWithSvgLiteral(targetArg)) {
            context.report({ node: targetArg ?? callee.property, messageId: "fileMustBeSvg" });
          }
        }
      },
    };
  },
};
