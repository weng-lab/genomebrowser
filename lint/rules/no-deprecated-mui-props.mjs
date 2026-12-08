const DEPRECATED_TEXTFIELD_PROPS = new Map([
  ["inputProps", "slotProps.htmlInput"],
  ["InputProps", "slotProps.input"],
  ["InputLabelProps", "slotProps.inputLabel"],
  ["FormHelperTextProps", "slotProps.formHelperText"],
  ["SelectProps", "slotProps.select"],
]);

export const noDeprecatedMuiProps = {
  meta: {
    type: "problem",
    docs: {
      description:
        "Forbid deprecated MUI v7 TextField props (inputProps, InputProps, InputLabelProps, FormHelperTextProps, SelectProps) in favor of slotProps.",
    },
    messages: {
      deprecated:
        "Avoid deprecated MUI v7 TextField prop `{{prop}}`; use `{{replacement}}` instead.",
    },
  },
  create(context) {
    return {
      JSXOpeningElement(node) {
        if (node.name?.type !== "JSXIdentifier" || node.name.name !== "TextField") return;
        for (const attr of node.attributes ?? []) {
          if (attr.type !== "JSXAttribute" || attr.name?.type !== "JSXIdentifier") continue;
          const replacement = DEPRECATED_TEXTFIELD_PROPS.get(attr.name.name);
          if (replacement) {
            context.report({
              node: attr.name,
              messageId: "deprecated",
              data: { prop: attr.name.name, replacement },
            });
          }
        }
      },
    };
  },
};
