/**
 * Repository-wide rules that Oxlint's built-in rules cannot express. Each message states the fix.
 */

import { noDynamicIn } from "./rules/no-dynamic-in.mjs";
import { noOwnSourceMock } from "./rules/no-own-source-mock.mjs";
import { storeHookName } from "./rules/store-hook-name.mjs";

export default {
  meta: { name: "genomebrowser" },
  rules: {
    "no-own-source-mock": noOwnSourceMock,
    "store-hook-name": storeHookName,
    "no-dynamic-in": noDynamicIn,
  },
};
