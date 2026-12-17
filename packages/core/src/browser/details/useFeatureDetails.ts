import { useTrackRuntime } from "../../modules/trackRuntimeState";
import {
  useFeatureDetailsStore,
  useGenomeBrowser,
  useRegistry,
} from "../state/browserContextState";
import { detailsSignature } from "./detailsSignature";
import type { FeatureDetailsTarget } from "./types";

/**
 * Where a track renderer shows the details of a feature the user selects: the host's
 * container while `GenomeBrowser`'s `featureDetails` is given and the track's module has a
 * `detailsComponent`, or `null`, so the track shows them itself, if at all.
 */
export function useFeatureDetails<DetailsItem>(): FeatureDetailsTarget<DetailsItem> | null {
  const runtime = useTrackRuntime();
  const registry = useRegistry();
  const { useTrackStore } = useGenomeBrowser();
  const hosted = useFeatureDetailsStore((state) => state.openInHost !== undefined);
  const show = useFeatureDetailsStore((state) => state.show);
  if (!hosted || !registry.get(runtime.type).detailsComponent) return null;
  return {
    show: (item) => {
      // The track as its renderer drew it, which the feature came from.
      const drawn = runtime.getContext();
      const track = useTrackStore.getState().getTrack(drawn.base.id);
      if (!track) return;
      const signature = detailsSignature(registry.get(track.type), track);
      // The track has replaced the data the feature came from and is about to draw the new data,
      // so the feature may not be in it.
      if (detailsSignature(registry.get(drawn.type), drawn) !== signature) return;
      show(drawn.base.id, item, signature);
    },
  };
}
