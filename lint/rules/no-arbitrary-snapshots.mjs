function toPosix(filePath) {
  return filePath.replaceAll("\\", "/");
}

function staticStringValue(node) {
  if (!node) return null;
  if (node.type === "Literal" && typeof node.value === "string") return node.value;
  if (
    node.type === "TemplateLiteral" &&
    node.expressions.length === 0 &&
    node.quasis.length === 1
  ) {
    return node.quasis[0].value.cooked ?? node.quasis[0].value.raw;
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
        "toMatchInlineSnapshot() is reserved for @weng-lab/render-probe render budgets. Assert observable values directly instead of snapshotting objects or JSX.",
      fileMustBeSvg:
        "toMatchFileSnapshot() is reserved for .svg track render snapshots. Use an explicit assertion for non-SVG outputs.",
    },
  },
  create(context) {
    const filename = toPosix(context.filename ?? context.getFilename?.() ?? "");
    let usesRenderProbe = /(?:^|\/)packages\/render-probe\//.test(filename);
    const pendingInlineSnapshots = [];

    return {
      ImportDeclaration(node) {
        if (node.source?.value === "@weng-lab/render-probe") usesRenderProbe = true;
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
          pendingInlineSnapshots.push(callee.property);
        } else if (method === "toMatchFileSnapshot") {
          const target = staticStringValue(node.arguments[0]);
          if (target !== null && !target.endsWith(".svg")) {
            context.report({ node: node.arguments[0], messageId: "fileMustBeSvg" });
          }
        }
      },
      "Program:exit"() {
        if (!usesRenderProbe) {
          for (const node of pendingInlineSnapshots) {
            context.report({ node, messageId: "inlineRequiresRenderProbe" });
          }
        }
      },
    };
  },
};
