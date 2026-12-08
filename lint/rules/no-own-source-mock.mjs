export const noOwnSourceMock = {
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
