const HEX_COLOR_PATTERN_RE = /^\^#\[(?:0-9a-f|0-9a-fA-F|0-9A-Fa-f)\]\{6\}\$$/;

export const useHexColorSchema = {
  meta: {
    type: "problem",
    docs: {
      description:
        "Reuse hexColorSchema from apps/web/platform/color.ts instead of duplicating 6-digit hex color regexes.",
    },
    messages: {
      duplicateHex:
        "Reuse `hexColorSchema` from `apps/web/platform/color.ts` instead of duplicating a #RRGGBB regex.",
    },
  },
  create(context) {
    return {
      Literal(node) {
        if (node.regex && HEX_COLOR_PATTERN_RE.test(node.regex.pattern)) {
          context.report({ node, messageId: "duplicateHex" });
        }
      },
    };
  },
};
