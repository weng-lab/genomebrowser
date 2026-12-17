import { create, type StoreApi, type UseBoundStore } from "zustand";

/** The feature a track last selected, while the host shows feature details. */
export type ShownFeatureDetails =
  | {
      stale: false;
      /** What the module's `detailsComponent` renders. */
      item: unknown;
      /** The track's fetch signature when the feature was selected. */
      signature: string;
      /** Changes on every show, so showing another feature starts its details afresh. */
      version: number;
    }
  /** The track's data changed since, so the feature may no longer be in it. */
  | { stale: true; version: number };

export type FeatureDetailsStore = {
  /** Each track's last selected feature, by track ID, kept while the track's renderer remounts. */
  details: ReadonlyMap<string, ShownFeatureDetails>;
  /** The host's `FeatureDetailsHost.onOpen`, while it shows feature details. */
  openInHost?: (trackId: string) => void;
  setOpenInHost: (openInHost: ((trackId: string) => void) | undefined) => void;
  /** Keeps a track's selected feature, then asks the host to show it. Does nothing without a host. */
  show: (trackId: string, item: unknown, signature: string) => void;
  /**
   * Follows the tracks: forgets a track's details once `signature` returns `undefined` for it, as
   * for a removed track, and marks them stale for good once it returns another signature, even if
   * the earlier one returns later.
   */
  sync: (signature: (trackId: string) => string | undefined) => void;
};

export type FeatureDetailsStoreInstance = UseBoundStore<StoreApi<FeatureDetailsStore>>;

export function createFeatureDetailsStore(): FeatureDetailsStoreInstance {
  let version = 0;
  return create<FeatureDetailsStore>((set, get) => ({
    details: new Map(),
    openInHost: undefined,
    setOpenInHost: (openInHost) => set({ openInHost }),
    show: (trackId, item, signature) => {
      const { openInHost, details } = get();
      if (!openInHost) return;
      version += 1;
      set({
        details: new Map(details).set(trackId, { stale: false, item, signature, version }),
      });
      openInHost(trackId);
    },
    sync: (signature) => {
      const { details } = get();
      let changed = false;
      const next = new Map<string, ShownFeatureDetails>();
      for (const [trackId, shown] of details) {
        const current = signature(trackId);
        if (current === undefined) {
          changed = true;
        } else if (!shown.stale && shown.signature !== current) {
          changed = true;
          next.set(trackId, { stale: true, version: shown.version });
        } else {
          next.set(trackId, shown);
        }
      }
      if (changed) set({ details: next });
    },
  }));
}
