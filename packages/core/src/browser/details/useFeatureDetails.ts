import { createFetchSignature } from "../../modules/fetchOnChange";
import { useTrackRuntime } from "../../modules/trackRuntimeState";
import {
  useFeatureDetailsStore,
  useGenomeBrowser,
  useRegistry,
} from "../state/browserContextState";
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
      const { base } = runtime.getContext();
      const track = useTrackStore.getState().getTrack(base.id);
      if (!track) return;
      show(base.id, item, createFetchSignature(registry.get(track.type), track));
    },
  };
}
