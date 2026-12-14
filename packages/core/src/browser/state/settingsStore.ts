import { create } from "zustand";
import type { StoreApi, UseBoundStore } from "zustand";
import type { SettingsPosition } from "../settings/types";

export type SettingsStore = {
  trackId?: string;
  trackSetId?: string;
  /** Opens a track set's settings: in the host's place when it shows them, else in the window. */
  openTrackSetSettings: (trackSetId: string, position?: SettingsPosition) => void;
  position: SettingsPosition;
  /** Opens a track's settings: in the host's place when it shows them, else in the window. */
  openSettings: (trackId: string, position: SettingsPosition) => void;
  closeSettings: () => void;
  /** The host's `TrackSettingsHost.onOpen`, while it shows track settings. */
  openInHost?: (trackId: string) => void;
  setOpenInHost: (openInHost: ((trackId: string) => void) | undefined) => void;
  /** The host's `TrackSetSettingsHost.onOpen`, while it shows track set settings. */
  openTrackSetInHost?: (trackSetId: string) => void;
  setOpenTrackSetInHost: (openTrackSetInHost: ((trackSetId: string) => void) | undefined) => void;
  /** The host's `TrackSettingsHost.shownTrackId`, while it shows track settings. */
  shownInHost?: string;
  setShownInHost: (trackId: string | undefined) => void;
};

export type SettingsStoreInstance = UseBoundStore<StoreApi<SettingsStore>>;

export function createSettingsStore(): SettingsStoreInstance {
  return create<SettingsStore>((set, get) => ({
    trackId: undefined,
    trackSetId: undefined,
    openTrackSetSettings: (trackSetId, position = { x: 0, y: 0 }) => {
      const { openTrackSetInHost } = get();
      if (openTrackSetInHost) {
        openTrackSetInHost(trackSetId);
      } else {
        set({ trackSetId, trackId: undefined, position });
      }
    },
    position: { x: 0, y: 0 },
    openSettings: (trackId, position) => {
      const { openInHost } = get();
      if (openInHost) {
        openInHost(trackId);
      } else {
        set({ trackId, position, trackSetId: undefined });
      }
    },
    closeSettings: () => set({ trackId: undefined, trackSetId: undefined }),
    openInHost: undefined,
    setOpenInHost: (openInHost) => set({ openInHost }),
    openTrackSetInHost: undefined,
    setOpenTrackSetInHost: (openTrackSetInHost) => set({ openTrackSetInHost }),
    shownInHost: undefined,
    setShownInHost: (shownInHost) => set({ shownInHost }),
  }));
}

/**
 * The track whose settings show now: the one in the browser's window, or the one the host
 * says it shows while it shows them. The browser shades that track in its color.
 */
export function shownSettingsTrack(state: SettingsStore): string | undefined {
  if (state.openInHost) {
    return state.shownInHost;
  }
  return state.trackSetId ? undefined : state.trackId;
}
