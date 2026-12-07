function isStringLiteralKey(node) {
  let current = node;
  while (
    current &&
    (current.type === "ParenthesizedExpression" ||
      current.type === "TSAsExpression" ||
      current.type === "TSTypeAssertion" ||
      current.type === "TSSatisfiesExpression" ||
      current.type === "TSNonNullExpression")
  ) {
    current = current.expression;
  }
  if (current?.type === "Literal" && typeof current.value === "string") return true;
  return (
    current?.type === "TemplateLiteral" &&
    current.expressions.length === 0 &&
    current.quasis.length === 1
  );
}

export const noDynamicIn = {
  meta: {
    type: "problem",
    docs: {
      description:
        "Dynamic in checks are true for inherited names such as constructor and toString.",
    },
    messages: {
      dynamic:
        'Do not test a dynamic key with the in operator. It is true for inherited names such as "constructor" and "toString". Use Object.hasOwn(record, key). A string literal is fine for narrowing a union.',
    },
  },
  create(context) {
    return {
      BinaryExpression(node) {
        if (node.operator !== "in" || isStringLiteralKey(node.left)) return;
        context.report({ node, messageId: "dynamic" });
      },
    };
  },
};
