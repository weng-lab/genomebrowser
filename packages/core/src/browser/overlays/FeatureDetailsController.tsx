import { memo, useEffect, useLayoutEffect, type ComponentType } from "react";
import { createPortal } from "react-dom";
import Typography from "@mui/material/Typography";
import type { TrackRuntimeContext } from "../../modules/types";
import { detailsSignature } from "../details/detailsSignature";
import type { FeatureDetailsHost } from "../details/types";
import {
  useFeatureDetailsStore,
  useGenomeBrowser,
  useRegistry,
} from "../state/browserContextState";

type DetailsComponent = ComponentType<{ item: unknown; context: TrackRuntimeContext }>;

/**
 * Shows each track's feature details in the host's containers while `featureDetails` is given.
 * Without a host, tracks show details themselves. Details go with their track: a removed
 * track's are forgotten, as is every track's when the browser gets another track store, so a
 * track added later with the same ID starts with none, and a change to what the track fetches,
 * or to its type, replaces them with a prompt. Memoized, so the canvas's renders, such as on
 * every pan, skip it while the host is unchanged.
 */
export const FeatureDetailsController = memo(function FeatureDetailsController({
  host,
}: {
  host?: FeatureDetailsHost;
}) {
  const setOpenInHost = useFeatureDetailsStore((state) => state.setOpenInHost);
  const onOpen = host?.onOpen;
  // Before the browser paints, so a feature never opens a track's window while a host is given.
  useLayoutEffect(() => {
    setOpenInHost(onOpen);
    return () => setOpenInHost(undefined);
  }, [onOpen, setOpenInHost]);
  const { useTrackStore } = useGenomeBrowser();
  const sync = useFeatureDetailsStore((state) => state.sync);
  useEffect(() => {
    sync(() => undefined);
    return useTrackStore.subscribe((state) =>
      sync((trackId) => {
        const track = state.getTrack(trackId);
        return track && detailsSignature(state.registry.get(track.type), track);
      }),
    );
  }, [useTrackStore, sync]);

  if (!host) return null;
  return [...host.containers].map(([trackId, container]) =>
    createPortal(<HostDetails trackId={trackId} />, container, trackId),
  );
});

/** A host container's content: the track's last selected feature, while the track exists. */
function HostDetails({ trackId }: { trackId: string }) {
  const { useTrackStore } = useGenomeBrowser();
  const registry = useRegistry();
  const track = useTrackStore((state) => state.getTrack(trackId));
  const details = useFeatureDetailsStore((state) => state.details.get(trackId));
  if (!track) return null;
  const Details = registry.get(track.type).detailsComponent as DetailsComponent | undefined;
  if (!details || !Details)
    return <Prompt>Select a feature in this track to see its details.</Prompt>;
  if (details.stale)
    return (
      <Prompt>The track's data changed. Select a feature in this track to see its details.</Prompt>
    );
  const context = {
    type: track.type,
    base: track.base,
    config: track.config,
    metadata: track.metadata ?? {},
  };
  return <Details key={details.version} item={details.item} context={context} />;
}

function Prompt({ children }: { children: string }) {
  return (
    <Typography variant="body2" color="text.secondary">
      {children}
    </Typography>
  );
}
