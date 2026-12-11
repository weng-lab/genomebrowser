/**
 * Require `@weng-lab/web` features, routes, and workspace components to build on the shared
 * UI primitives in `apps/web/shared/ui/` instead of importing raw MUI controls directly.
 */

const PRIMITIVE_REPLACEMENTS = new Map([
  ["Button", "shared/ui/Button (`Button`)"],
  ["IconButton", "shared/ui/IconButton (`IconButton` or `MoreActionsButton`)"],
  ["TextField", "shared/ui/TextField (`TextField`, `SearchField`, or `SelectField`)"],
  ["Checkbox", "shared/ui/CheckboxField (`CheckboxField`)"],
  ["Switch", "shared/ui/SwitchField (`SwitchField`)"],
  ["Alert", "shared/ui/InlineAlert (`InlineAlert`)"],
  ["Menu", "shared/ui/ActionMenu (`ActionMenu` or `MenuSurface`)"],
  ["Dialog", "shared/ui/ModalDialog (`ModalDialog`, `DialogForm`, or `ConfirmDialog`)"],
  ["DialogTitle", "shared/ui/ModalDialog (`ModalDialog`, `DialogForm`, or `ConfirmDialog`)"],
  ["DialogContent", "shared/ui/ModalDialog (`ModalDialog`, `DialogForm`, or `ConfirmDialog`)"],
  ["DialogContentText", "shared/ui/ModalDialog (`ModalDialog`, `DialogForm`, or `ConfirmDialog`)"],
  ["DialogActions", "shared/ui/ModalDialog (`ModalDialog`, `DialogForm`, or `ConfirmDialog`)"],
]);

function isTypeOnlyImport(node) {
  if (node.importKind === "type") {
    return true;
  }
  return (
    Array.isArray(node.specifiers) &&
    node.specifiers.length > 0 &&
    node.specifiers.every((specifier) => specifier.importKind === "type")
  );
}

export const useUiPrimitives = {
  meta: {
    type: "problem",
    docs: {
      description:
        "Use shared/ui primitives instead of importing raw MUI buttons, inputs, dialogs, alerts, or menus directly in apps/web.",
    },
    messages: {
      usePrimitive:
        "Import from {{replacement}} instead of raw MUI `{{name}}` so every screen shares one design system.",
    },
  },
  create(context) {
    function report(node, name, replacement) {
      context.report({
        node,
        messageId: "usePrimitive",
        data: { name, replacement },
      });
    }

    return {
      ImportDeclaration(node) {
        if (isTypeOnlyImport(node)) {
          return;
        }
        const spec = node.source?.value;
        if (typeof spec !== "string") {
          return;
        }

        if (spec.startsWith("@mui/material/")) {
          const name = spec.slice("@mui/material/".length);
          const replacement = PRIMITIVE_REPLACEMENTS.get(name);
          if (replacement) {
            report(node.source, name, replacement);
          }
          return;
        }

        if (spec === "@mui/material") {
          for (const specifier of node.specifiers ?? []) {
            if (specifier.type !== "ImportSpecifier" || specifier.importKind === "type") {
              continue;
            }
            const name = specifier.imported?.name;
            const replacement = name ? PRIMITIVE_REPLACEMENTS.get(name) : undefined;
            if (replacement) {
              report(specifier, name, replacement);
            }
          }
        }
      },
    };
  },
};
