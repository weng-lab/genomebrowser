/**
 * Repository-wide rules that Oxlint's built-in rules cannot express. Each message states the fix.
 */

import { noArbitrarySnapshots } from "./rules/no-arbitrary-snapshots.mjs";
import { noDeprecatedMuiProps } from "./rules/no-deprecated-mui-props.mjs";
import { noDynamicIn } from "./rules/no-dynamic-in.mjs";
import { noOwnSourceMock } from "./rules/no-own-source-mock.mjs";
import { noPublicSecretEnv } from "./rules/no-public-secret-env.mjs";
import { noStaticJsxId } from "./rules/no-static-jsx-id.mjs";
import { noTrackGlobalListeners } from "./rules/no-track-global-listeners.mjs";
import { preferFeatureEvents } from "./rules/prefer-feature-events.mjs";
import { requireDisableReason } from "./rules/require-disable-reason.mjs";
import { testLayout } from "./rules/test-layout.mjs";
import { storeHookName } from "./rules/store-hook-name.mjs";

export default {
  meta: { name: "genomebrowser" },
  rules: {
    "test-layout": testLayout,
    "no-own-source-mock": noOwnSourceMock,
    "store-hook-name": storeHookName,
    "no-dynamic-in": noDynamicIn,
    "require-disable-reason": requireDisableReason,
    "no-arbitrary-snapshots": noArbitrarySnapshots,
    "no-track-global-listeners": noTrackGlobalListeners,
    "no-public-secret-env": noPublicSecretEnv,
    "no-static-jsx-id": noStaticJsxId,
    "no-deprecated-mui-props": noDeprecatedMuiProps,
    "prefer-feature-events": preferFeatureEvents,
  },
};
