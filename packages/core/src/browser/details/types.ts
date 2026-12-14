import type { ReactNode } from "react";

/**
 * Shows the details of a feature the user selects, such as a ClinVar variant, in the host's
 * elements, such as an app's side panel, instead of the track's own window. Each track's
 * details show in a container of their own.
 */
export type FeatureDetailsHost = {
  /** The user selected a feature in a track. Show that track's details, then add a container. */
  onOpen: (trackId: string) => void;
  /**
   * The element each track's details render into, by track ID. The browser renders them
   * through a portal, so they keep its stores and theme; an ID with no track renders nothing,
   * and a track with no selected feature yet shows a prompt to select one.
   */
  containers: ReadonlyMap<string, Element>;
};

/** Where a track renderer shows a selected feature's details while the host shows them. */
export type FeatureDetailsTarget = {
  /**
   * Shows `content` as this track's details in the host's container, replacing the last
   * feature's, and asks the host to show it. The browser keeps the content, not the renderer,
   * so it stays while the track loads new data. Build it with everything it needs, since it
   * renders outside the track.
   */
  show: (content: ReactNode) => void;
};
