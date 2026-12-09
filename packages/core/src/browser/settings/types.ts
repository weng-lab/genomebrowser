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
   * through a portal, so they keep its stores, data, and theme; an ID with no track renders
   * nothing.
   */
  containers: ReadonlyMap<string, Element>;
  /**
   * What a container shows for a track, in place of the browser's pane: build it from
   * `TrackSettingsFields` and `useTrackSettingsActions`. It renders within the browser, so
   * they work, and is called as a component of its own, so it may call hooks. Called only
   * while the track exists.
   */
  renderPane?: (trackId: string) => ReactNode;
  /**
   * The track whose settings the user sees now, such as in the selected tab of a shown panel,
   * or none. The browser shades that track in its color, as it does while its window is open.
   */
  shownTrackId?: string;
};
