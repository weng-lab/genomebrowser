"use client";

import DeleteOutline from "@mui/icons-material/DeleteOutline";
import PushPin from "@mui/icons-material/PushPin";
import PushPinOutlined from "@mui/icons-material/PushPinOutlined";
import { TrackSettingsFields, useTrackSettingsActions } from "@weng-lab/genomebrowser";
import { SettingsPane } from "./SettingsPane";

/**
 * A track's settings in its right panel tab: the track's title with Pin and Remove, then its
 * settings, metadata, and image download. The browser renders it into the tab, so it has the
 * browser's stores.
 */
export function TrackSettingsPane({ trackId }: { trackId: string }) {
  const { title, isPinned, pinLabel, isInteractionBlocked, togglePin, remove } =
    useTrackSettingsActions(trackId);
  // The browser renders the pane only while the track exists; this narrows the title's type.
  if (title === undefined) {
    return null;
  }
  return (
    <SettingsPane
      title={title}
      actions={[
        {
          // Its name says what it does next, Pin or Unpin, and its icon fills while pinned.
          id: "pin",
          label: pinLabel,
          icon: isPinned ? <PushPin /> : <PushPinOutlined />,
          disabled: isInteractionBlocked,
          onClick: togglePin,
        },
        {
          label: "Remove track",
          icon: <DeleteOutline />,
          destructive: true,
          disabled: isInteractionBlocked,
          onClick: remove,
        },
      ]}
    >
      <TrackSettingsFields trackId={trackId} />
    </SettingsPane>
  );
}
