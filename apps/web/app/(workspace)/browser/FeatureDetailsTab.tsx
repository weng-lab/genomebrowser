"use client";

import InfoOutlined from "@mui/icons-material/InfoOutlined";
import { BrowserToolTab } from "./BrowserToolTab";
import { TabContainer, TabIconDisc } from "./tabParts";

/**
 * The right panel tab for the feature last selected in one track, such as a ClinVar variant.
 * The browser renders the details into it, so they keep the track's data. Reading details
 * changes nothing in the session, so the tab stays usable while the agent holds control.
 */
export function FeatureDetailsTab({ trackId }: { trackId: string }) {
  return (
    <BrowserToolTab>{() => <TabContainer kind="featureDetails" id={trackId} />}</BrowserToolTab>
  );
}

/** A feature details tab's icon: an info mark in the track's color, beside its settings gear. */
export function FeatureDetailsIcon({ color }: { color: string }) {
  return (
    <TabIconDisc color={color}>
      <InfoOutlined />
    </TabIconDisc>
  );
}
