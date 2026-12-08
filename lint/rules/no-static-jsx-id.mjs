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

export const noStaticJsxId = {
  meta: {
    type: "problem",
    docs: {
      description:
        "Forbid static string id attributes in embeddable library components so multiple browser instances never collide in the DOM.",
    },
    messages: {
      staticId:
        'Do not hardcode static DOM id "{{value}}" inside a reusable library component; multiple mounted browser instances would collide. Generate a per-instance ID with React useId().',
    },
  },
  create(context) {
    return {
      JSXAttribute(node) {
        if (node.name?.type !== "JSXIdentifier" || node.name.name !== "id") return;
        const val = node.value;
        if (val?.type === "Literal" && typeof val.value === "string" && val.value.length > 0) {
          context.report({ node, messageId: "staticId", data: { value: val.value } });
        } else if (val?.type === "JSXExpressionContainer" && staticStringValue(val.expression)) {
          context.report({
            node,
            messageId: "staticId",
            data: { value: staticStringValue(val.expression) },
          });
        }
      },
    };
  },
};
