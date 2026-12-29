import type { TrackSettingsComponent, TrackSettingsProps } from "@weng-lab/genomebrowser";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { onTestFinished } from "vitest";

/** Hosts can reject an edit or undo by passing back the very same track object.
 * A store update would validate and copy it, hiding that sequence from the form. */
export function hostSettings<Config, Item>(
  Settings: TrackSettingsComponent<Config, Item>,
  updateTrack: TrackSettingsProps<Config, Item>["updateTrack"],
) {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  onTestFinished(() => {
    act(() => root.unmount());
    container.remove();
  });
  return {
    container,
    show(track: TrackSettingsProps<Config, Item>["track"]) {
      act(() =>
        root.render(<Settings track={track} displayOptions={["full"]} updateTrack={updateTrack} />),
      );
    },
  };
}
