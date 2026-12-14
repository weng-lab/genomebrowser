import type { ReactNode } from "react";
import { create, type StoreApi, type UseBoundStore } from "zustand";

/** The details a track last showed for a selected feature. */
export type ShownFeatureDetails = {
  content: ReactNode;
  /** Changes on every show, so showing another feature starts its details afresh. */
  version: number;
};

export type FeatureDetailsStore = {
  /** Each track's last shown details, by track ID, kept while the track's renderer remounts. */
  details: ReadonlyMap<string, ShownFeatureDetails>;
  /** The host's `FeatureDetailsHost.onOpen`, while it shows feature details. */
  openInHost?: (trackId: string) => void;
  setOpenInHost: (openInHost: ((trackId: string) => void) | undefined) => void;
  /** Keeps a track's details, then asks the host to show them. Does nothing without a host. */
  show: (trackId: string, content: ReactNode) => void;
  /** Forgets the details of every track that `keep` rejects, or of every track without it. */
  forget: (keep?: (trackId: string) => boolean) => void;
};

export type FeatureDetailsStoreInstance = UseBoundStore<StoreApi<FeatureDetailsStore>>;

export function createFeatureDetailsStore(): FeatureDetailsStoreInstance {
  let version = 0;
  return create<FeatureDetailsStore>((set, get) => ({
    details: new Map(),
    openInHost: undefined,
    setOpenInHost: (openInHost) => set({ openInHost }),
    show: (trackId, content) => {
      const { openInHost, details } = get();
      if (!openInHost) return;
      version += 1;
      set({ details: new Map(details).set(trackId, { content, version }) });
      openInHost(trackId);
    },
    forget: (keep) => {
      const { details } = get();
      const kept = new Map([...details].filter(([trackId]) => keep?.(trackId) ?? false));
      if (kept.size !== details.size) set({ details: kept });
    },
  }));
}
