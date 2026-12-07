import { create, type StoreApi, type UseBoundStore } from "zustand";
import type { SettingsPosition } from "../settings/types";

export type SettingsStore = {
  trackId?: string;
  trackSetId?: string;
  openTrackSetSettings: (trackSetId: string, position?: SettingsPosition) => void;
  position: SettingsPosition;
  /** Opens a track's settings: in the host's place when it shows them, else in the window. */
  openSettings: (trackId: string, position: SettingsPosition) => void;
  closeSettings: () => void;
  /** The host's `TrackSettingsHost.onOpen`, while it shows track settings. */
  openInHost?: (trackId: string) => void;
  setOpenInHost: (openInHost: ((trackId: string) => void) | undefined) => void;
};

export type SettingsStoreInstance = UseBoundStore<StoreApi<SettingsStore>>;

export function createSettingsStore(): SettingsStoreInstance {
  return create<SettingsStore>((set, get) => ({
    trackId: undefined,
    trackSetId: undefined,
    openTrackSetSettings: (trackSetId, position = { x: 0, y: 0 }) =>
      set({ trackSetId, trackId: undefined, position }),
    position: { x: 0, y: 0 },
    openSettings: (trackId, position) => {
      const { openInHost } = get();
      if (openInHost) openInHost(trackId);
      else set({ trackId, position, trackSetId: undefined });
    },
    closeSettings: () => set({ trackId: undefined, trackSetId: undefined }),
    openInHost: undefined,
    setOpenInHost: (openInHost) => set({ openInHost }),
  }));
}
