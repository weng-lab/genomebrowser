/**
 * Web-app rules that Oxlint's built-in rules cannot express. Each message states the fix.
 */

import { importBoundaries } from "./rules/import-boundaries.mjs";
import { noUnboundedRequestBody } from "./rules/no-unbounded-request-body.mjs";
import { useHexColorSchema } from "./rules/use-hex-color-schema.mjs";
import { useUiPrimitives } from "./rules/use-ui-primitives.mjs";

export default {
  meta: { name: "web" },
  rules: {
    "import-boundaries": importBoundaries,
    "no-unbounded-request-body": noUnboundedRequestBody,
    "use-hex-color-schema": useHexColorSchema,
    "use-ui-primitives": useUiPrimitives,
  },
};
