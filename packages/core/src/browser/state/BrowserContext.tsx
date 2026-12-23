import { useEffect, useLayoutEffect, useMemo, useState, type ReactNode } from "react";
import { createTrackDataController } from "../data/trackDataController";
import { createFeatureDetailsStore } from "../details/featureDetailsStore";
import { createTooltipStore } from "../tooltip/tooltipStore";
import { connectTooltipDismissal } from "../tooltip/useTooltipDismissal";
import { BrowserContext } from "./browserContextState";
import { createContextMenuStore } from "./contextMenuStore";
import { createSettingsStore } from "./settingsStore";
import type { BrowserStoreInstance } from "./browserStore";
import type { TrackStoreInstance } from "./trackStore";

export function BrowserProvider({
  children,
  browserStore,
  trackStore,
  trackWidth,
}: {
  children: ReactNode;
  browserStore: BrowserStoreInstance;
  trackStore: TrackStoreInstance;
  trackWidth: number;
}) {
  // Private UI stores live for this mount, including across source replacement.
  const [ui] = useState(() => ({
    contextMenuStore: createContextMenuStore(),
    settingsStore: createSettingsStore(),
    tooltipStore: createTooltipStore(),
  }));
  const [source, setSource] = useState(() => ({
    browserStore,
    trackStore,
    dataController: createTrackDataController({ browserStore, trackStore, trackWidth }),
    featureDetailsStore: createFeatureDetailsStore(),
    pendingSettings: new Map<string, unknown>(),
  }));

  // A new supplied store pair needs a new controller before descendants render. Selected
  // features and unfinished settings belong to the track store's tracks, so another track store
  // starts with none, and no render pairs one store's with another's track of the same ID.
  if (source.browserStore !== browserStore || source.trackStore !== trackStore) {
    setSource({
      browserStore,
      trackStore,
      dataController: createTrackDataController({ browserStore, trackStore, trackWidth }),
      featureDetailsStore:
        source.trackStore === trackStore ? source.featureDetailsStore : createFeatureDetailsStore(),
      pendingSettings: source.trackStore === trackStore ? source.pendingSettings : new Map(),
    });
  }

  useEffect(() => connectTooltipDismissal(ui.tooltipStore.getState().dismissAll), [ui]);
  const { dataController } = source;
  useLayoutEffect(() => dataController.connect(), [dataController]);
  useLayoutEffect(() => dataController.setTrackWidth(trackWidth), [dataController, trackWidth]);
  const context = useMemo(() => ({ ...source, ...ui }), [source, ui]);
  return <BrowserContext.Provider value={context}>{children}</BrowserContext.Provider>;
}
