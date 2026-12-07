const PUBLIC_SECRET_ENV_RE =
  /^(?:NEXT_PUBLIC|VITE)_[A-Z0-9_]*(?:SECRET|API_KEY|PASSWORD|TOKEN|DATABASE_URL|REDIS_URL)(?:$|[A-Z0-9_]*)/;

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

export const noPublicSecretEnv = {
  meta: {
    type: "problem",
    docs: {
      description:
        "Prevent exposing secrets, API keys, tokens, or database/Redis URLs through client-bundled NEXT_PUBLIC_* or VITE_* environment variables.",
    },
    messages: {
      publicSecret:
        "Do not expose secret/credential environment variable `{{name}}` with a client-bundled NEXT_PUBLIC_/VITE_ prefix. Keep it server-only.",
    },
  },
  create(context) {
    function isEnvObject(node) {
      if (!node) return false;
      if (
        node.type === "MemberExpression" &&
        !node.computed &&
        node.property?.type === "Identifier" &&
        node.property.name === "env"
      ) {
        if (node.object?.type === "Identifier" && node.object.name === "process") return true;
        if (node.object?.type === "MetaProperty") return true;
      }
      return false;
    }

    return {
      MemberExpression(node) {
        if (!isEnvObject(node.object)) return;
        const name = !node.computed
          ? node.property?.type === "Identifier"
            ? node.property.name
            : null
          : staticStringValue(node.property);
        if (name && PUBLIC_SECRET_ENV_RE.test(name)) {
          context.report({ node: node.property, messageId: "publicSecret", data: { name } });
        }
      },
    };
  },
};
