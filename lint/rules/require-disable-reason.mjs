const DISABLE_DIRECTIVE_RE = /^\s*(?:oxlint|eslint)-disable(?:-next-line|-line)?(?:\s+([\s\S]*))?$/;

export const requireDisableReason = {
  meta: {
    type: "problem",
    docs: {
      description:
        "Require every oxlint-disable/eslint-disable directive to name rule(s) and explain why after `--`.",
    },
    messages: {
      missingRule:
        "Name the suppressed rule(s) and explain why: `// oxlint-disable-next-line <rule> -- <reason>`.",
      missingReason:
        "Explain why this suppression is needed after `--`: `// oxlint-disable-next-line <rule> -- <reason>`.",
    },
  },
  create(context) {
    return {
      Program() {
        const sourceCode = context.sourceCode ?? context.getSourceCode?.();
        const comments = sourceCode?.getAllComments?.() ?? [];
        for (const comment of comments) {
          const match = comment.value.match(DISABLE_DIRECTIVE_RE);
          if (!match) continue;
          const rest = (match[1] ?? "").trim();
          if (!rest) {
            context.report({ node: comment, messageId: "missingRule" });
            continue;
          }
          const sepIndex = rest.indexOf("--");
          if (sepIndex === -1) {
            context.report({ node: comment, messageId: "missingReason" });
            continue;
          }
          const rulesPart = rest.slice(0, sepIndex).trim();
          const reasonPart = rest.slice(sepIndex + 2).trim();
          if (!rulesPart) {
            context.report({ node: comment, messageId: "missingRule" });
          } else if (!reasonPart) {
            context.report({ node: comment, messageId: "missingReason" });
          }
        }
      },
    };
  },
};
