"use client";

import LayersClear from "@mui/icons-material/LayersClear";
import PushPin from "@mui/icons-material/PushPin";
import PushPinOutlined from "@mui/icons-material/PushPinOutlined";
import { TrackSetSettingsFields, useTrackSetSettingsActions } from "@weng-lab/genomebrowser";
import { SettingsPane } from "./SettingsPane";

/**
 * A track set's settings in its right panel tab: the set's title with Pin and Remove track set,
 * which keeps its tracks as standalone tracks, then whether it shows, its children's display,
 * sorting, and each child's visibility and settings. The browser renders it into the tab.
 */
export function TrackSetSettingsPane({ trackSetId }: { trackSetId: string }) {
  const { title, isPinned, pinLabel, isInteractionBlocked, togglePin, remove } =
    useTrackSetSettingsActions(trackSetId);
  // The browser renders the pane only while the track set exists; this narrows the title's type.
  if (title === undefined) {
    return null;
  }
  return (
    <SettingsPane
      title={title}
      actions={[
        {
          id: "pin",
          label: pinLabel,
          icon: isPinned ? <PushPin /> : <PushPinOutlined />,
          disabled: isInteractionBlocked,
          onClick: togglePin,
        },
        {
          // Not red: the set's tracks stay, as standalone tracks.
          label: "Remove track set",
          icon: <LayersClear />,
          disabled: isInteractionBlocked,
          onClick: remove,
        },
      ]}
    >
      <TrackSetSettingsFields trackSetId={trackSetId} />
    </SettingsPane>
  );
}
