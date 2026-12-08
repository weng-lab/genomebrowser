const isFunction = (node) =>
  node?.type === "ArrowFunctionExpression" || node?.type === "FunctionExpression";

export const storeHookName = {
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
