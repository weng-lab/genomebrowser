const GENOMEBROWSER_SPECIFIER = "@weng-lab/genomebrowser";

export const preferFeatureEvents = {
  meta: {
    type: "problem",
    docs: {
      description:
        "Prefer shared useFeatureEvents over hand-rolled useInteraction + useTooltip wiring in track renderers.",
    },
    messages: {
      preferFeatureEvents:
        'Do not wire useInteraction and useTooltip by hand in a track renderer; use useFeatureEvents from "../shared/featureEvents" so hover, click, and keyboard activation stay consistent, or document a non-feature exception with `// oxlint-disable-next-line genomebrowser/prefer-feature-events -- <reason>`.',
    },
  },
  create(context) {
    const interactionNames = new Set(["useInteraction"]);
    const tooltipNames = new Set(["useTooltip"]);
    const namespaceNames = new Set();
    const functionStack = [];

    const enterFunction = () => {
      functionStack.push({ interactionNodes: [], tooltipNodes: [] });
    };

    const exitFunction = () => {
      const scope = functionStack.pop();
      if (!scope) return;
      if (scope.interactionNodes.length > 0 && scope.tooltipNodes.length > 0) {
        context.report({
          node: scope.interactionNodes[0],
          messageId: "preferFeatureEvents",
        });
      }
    };

    return {
      ImportDeclaration(node) {
        const source = node.source?.value;
        for (const specifier of node.specifiers ?? []) {
          if (specifier.type === "ImportNamespaceSpecifier") {
            if (source === GENOMEBROWSER_SPECIFIER) {
              namespaceNames.add(specifier.local.name);
            }
            continue;
          }
          if (specifier.type !== "ImportSpecifier") continue;
          const importedName =
            specifier.imported?.type === "Identifier"
              ? specifier.imported.name
              : specifier.imported?.value;
          const localName = specifier.local.name;
          if (source === GENOMEBROWSER_SPECIFIER) {
            if (importedName === "useInteraction") interactionNames.add(localName);
            if (importedName === "useTooltip") tooltipNames.add(localName);
          } else {
            interactionNames.delete(localName);
            tooltipNames.delete(localName);
          }
        }
      },
      FunctionDeclaration: enterFunction,
      "FunctionDeclaration:exit": exitFunction,
      FunctionExpression: enterFunction,
      "FunctionExpression:exit": exitFunction,
      ArrowFunctionExpression: enterFunction,
      "ArrowFunctionExpression:exit": exitFunction,
      CallExpression(node) {
        const scope = functionStack.at(-1);
        if (!scope) return;
        const { callee } = node;
        if (callee.type === "Identifier") {
          if (interactionNames.has(callee.name)) scope.interactionNodes.push(node);
          else if (tooltipNames.has(callee.name)) scope.tooltipNodes.push(node);
          return;
        }
        if (
          callee.type === "MemberExpression" &&
          !callee.computed &&
          callee.object?.type === "Identifier" &&
          namespaceNames.has(callee.object.name) &&
          callee.property?.type === "Identifier"
        ) {
          if (callee.property.name === "useInteraction") scope.interactionNodes.push(node);
          else if (callee.property.name === "useTooltip") scope.tooltipNodes.push(node);
        }
      },
    };
  },
};
