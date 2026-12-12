import type { ReactNode } from "react";

export type SettingsPosition = {
  x: number;
  y: number;
};

export type SettingsModalProps = {
  trackId: string;
  position: SettingsPosition;
  closeSettings: () => void;
  children: ReactNode;
};

/**
 * Shows track settings where the host chooses instead of in the browser's window, such as in
 * an app's side panel. Track set settings still open in the browser's window.
 */
export type TrackSettingsHost = {
  /** The user asked for a track's settings, from its gear. Show them, then add a container. */
  onOpen: (trackId: string) => void;
  /**
   * The element each track's settings render into, by track ID. The browser renders them
   * through a portal, so they keep its stores and data; an ID with no track renders nothing.
   */
  containers: ReadonlyMap<string, Element>;
  /**
   * The track whose settings the user sees now, such as in the selected tab of a shown panel,
   * or none. The browser shades that track in its color, as it does while its window is open.
   */
  shownTrackId?: string;
};
