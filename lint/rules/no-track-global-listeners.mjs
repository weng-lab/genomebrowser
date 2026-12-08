const GLOBAL_EVENT_TARGETS = new Set(["window", "document", "globalThis"]);

export const noTrackGlobalListeners = {
  meta: {
    type: "problem",
    docs: {
      description:
        "Avoid attaching window/document listeners per track instance where one browser-level listener suffices.",
    },
    messages: {
      globalListener:
        "Do not attach {{target}}.addEventListener inside a track module; coordinate global listeners once per browser instance, or document the single-instance exception with `// oxlint-disable-next-line genomebrowser/no-track-global-listeners -- <reason>`.",
    },
  },
  create(context) {
    return {
      CallExpression(node) {
        const { callee } = node;
        if (
          callee.type !== "MemberExpression" ||
          callee.computed ||
          callee.property?.type !== "Identifier" ||
          callee.property.name !== "addEventListener" ||
          callee.object?.type !== "Identifier" ||
          !GLOBAL_EVENT_TARGETS.has(callee.object.name)
        ) {
          return;
        }
        context.report({
          node,
          messageId: "globalListener",
          data: { target: callee.object.name },
        });
      },
    };
  },
};
