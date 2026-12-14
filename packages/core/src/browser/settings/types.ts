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
 * an app's side panel. Track set settings open in the window unless `TrackSetSettingsHost`
 * shows them too.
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

/**
 * Shows track set settings where the host chooses instead of in the browser's window, as
 * `TrackSettingsHost` does for tracks. Track set IDs and track IDs are separate, so keep their
 * containers apart.
 */
export type TrackSetSettingsHost = {
  /** The user asked for a track set's settings, from its bracket. Show them, then add a container. */
  onOpen: (trackSetId: string) => void;
  /**
   * The element each track set's settings render into, by track set ID, through a portal. An ID
   * with no track set renders nothing.
   */
  containers: ReadonlyMap<string, Element>;
  /**
   * What a container shows for a track set, in place of the browser's pane: build it from
   * `TrackSetSettingsFields` and `useTrackSetSettingsActions`. It renders within the browser as a
   * component of its own, and only while the track set exists.
   */
  renderPane?: (trackSetId: string) => ReactNode;
};
