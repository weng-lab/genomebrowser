const UNBOUNDED_BODY_METHODS = new Set([
  "json",
  "text",
  "arrayBuffer",
  "bytes",
  "blob",
  "formData",
]);

function typeAnnotationNames(typeNode) {
  if (!typeNode) {
    return [];
  }
  if (typeNode.type === "TSTypeAnnotation") {
    return typeAnnotationNames(typeNode.typeAnnotation);
  }
  if (typeNode.type === "TSTypeReference") {
    const { typeName } = typeNode;
    if (typeName?.type === "Identifier") {
      return [typeName.name];
    }
    if (typeName?.type === "TSQualifiedName" && typeName.right?.type === "Identifier") {
      return [typeName.right.name];
    }
  }
  if (typeNode.type === "TSUnionType" || typeNode.type === "TSIntersectionType") {
    return typeNode.types.flatMap(typeAnnotationNames);
  }
  return [];
}

function bindingKindFromType(typeNode) {
  const names = typeAnnotationNames(typeNode);
  if (names.some((name) => name === "Request" || name === "NextRequest")) {
    return "request";
  }
  if (names.some((name) => name === "Response" || name === "NextResponse")) {
    return "response";
  }
  return null;
}

function unwrapTrivialExpression(node) {
  let current = node;
  while (
    current &&
    (current.type === "ParenthesizedExpression" ||
      current.type === "TSNonNullExpression" ||
      current.type === "TSSatisfiesExpression" ||
      current.type === "ChainExpression")
  ) {
    current = current.expression;
  }
  return current;
}

export const noUnboundedRequestBody = {
  meta: {
    type: "problem",
    docs: {
      description:
        "Require incoming Request bodies in apps/web server handlers to be read with a byte limit.",
    },
    messages: {
      unbounded:
        "Do not read an incoming Request body with .{{method}}(), which buffers unbounded memory on chunked requests. Use readJsonBody from apps/web/platform/server/readJsonBody.ts, or stream and bound bytes via request.body.getReader().",
    },
  },
  create(context) {
    const scopes = [new Map()];
    const currentScope = () => scopes[scopes.length - 1];
    const lookup = (name) => {
      for (let i = scopes.length - 1; i >= 0; i -= 1) {
        if (scopes[i].has(name)) {
          return scopes[i].get(name);
        }
      }
      return null;
    };

    const recordPattern = (pattern, initKind = null) => {
      if (!pattern) {
        return;
      }
      if (pattern.type === "Identifier") {
        const kind = bindingKindFromType(pattern.typeAnnotation) ?? initKind;
        currentScope().set(pattern.name, kind);
      } else if (pattern.type === "AssignmentPattern") {
        recordPattern(pattern.left, initKind);
      } else if (pattern.type === "RestElement") {
        recordPattern(pattern.argument, null);
      } else if (pattern.type === "ObjectPattern") {
        for (const prop of pattern.properties) {
          if (prop.type === "RestElement") {
            recordPattern(prop.argument, null);
          } else {
            recordPattern(prop.value, null);
          }
        }
      } else if (pattern.type === "ArrayPattern") {
        for (const elem of pattern.elements) {
          recordPattern(elem, null);
        }
      }
    };

    const enterFunction = (node) => {
      scopes.push(new Map());
      for (const param of node.params) {
        recordPattern(param);
      }
    };
    const exitScope = () => {
      scopes.pop();
    };

    const isWrappedRequestBodyResponse = (node) => {
      if (
        node?.type !== "NewExpression" ||
        node.callee?.type !== "Identifier" ||
        (node.callee.name !== "Response" && node.callee.name !== "NextResponse")
      ) {
        return false;
      }
      const arg = unwrapTrivialExpression(node.arguments?.[0]);
      return expressionKind(arg) === "request-body";
    };

    const expressionKind = (node) => {
      let current = unwrapTrivialExpression(node);
      while (current) {
        if (current.type === "AwaitExpression") {
          current = unwrapTrivialExpression(current.argument);
          continue;
        }
        if (current.type === "TSAsExpression" || current.type === "TSTypeAssertion") {
          const annotated = bindingKindFromType(current.typeAnnotation);
          if (annotated) {
            return annotated;
          }
          current = unwrapTrivialExpression(current.expression);
          continue;
        }
        if (
          current.type === "CallExpression" &&
          current.callee?.type === "MemberExpression" &&
          !current.callee.computed &&
          current.callee.property?.type === "Identifier" &&
          current.callee.property.name === "clone"
        ) {
          current = unwrapTrivialExpression(current.callee.object);
          continue;
        }
        break;
      }
      if (!current) {
        return null;
      }
      if (isWrappedRequestBodyResponse(current)) {
        return "request";
      }
      if (current.type === "NewExpression" && current.callee?.type === "Identifier") {
        if (current.callee.name === "Request" || current.callee.name === "NextRequest") {
          return "request";
        }
        if (current.callee.name === "Response" || current.callee.name === "NextResponse") {
          return "response";
        }
      }
      if (current.type === "CallExpression") {
        const { callee } = current;
        if (
          (callee.type === "Identifier" && callee.name === "fetch") ||
          (callee.type === "MemberExpression" &&
            !callee.computed &&
            callee.property?.type === "Identifier" &&
            callee.property.name === "fetch")
        ) {
          return "response";
        }
      }
      if (current.type === "Identifier") {
        const kind = lookup(current.name);
        if (kind) {
          return kind;
        }
        return current.name === "request" || current.name === "req" ? "request" : null;
      }
      if (
        current.type === "MemberExpression" &&
        !current.computed &&
        current.property?.type === "Identifier" &&
        (current.property.name === "request" || current.property.name === "req")
      ) {
        return "request";
      }
      if (
        current.type === "MemberExpression" &&
        !current.computed &&
        current.property?.type === "Identifier" &&
        current.property.name === "body" &&
        expressionKind(current.object) === "request"
      ) {
        return "request-body";
      }
      return null;
    };

    return {
      FunctionDeclaration: enterFunction,
      "FunctionDeclaration:exit": exitScope,
      FunctionExpression: enterFunction,
      "FunctionExpression:exit": exitScope,
      ArrowFunctionExpression: enterFunction,
      "ArrowFunctionExpression:exit": exitScope,
      BlockStatement() {
        scopes.push(new Map());
      },
      "BlockStatement:exit": exitScope,
      VariableDeclarator(node) {
        recordPattern(node.id, expressionKind(node.init));
      },
      CallExpression(node) {
        const { callee } = node;
        if (
          callee.type !== "MemberExpression" ||
          callee.computed ||
          callee.property?.type !== "Identifier" ||
          !UNBOUNDED_BODY_METHODS.has(callee.property.name)
        ) {
          return;
        }
        if (expressionKind(callee.object) === "request") {
          context.report({
            node,
            messageId: "unbounded",
            data: { method: callee.property.name },
          });
        }
      },
    };
  },
};
