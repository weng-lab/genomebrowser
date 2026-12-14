import { Fragment, memo, useEffect, useLayoutEffect } from "react";
import { createPortal } from "react-dom";
import Typography from "@mui/material/Typography";
import type { FeatureDetailsHost } from "../details/types";
import { useFeatureDetailsStore, useGenomeBrowser } from "../state/browserContextState";

/**
 * Shows each track's feature details in the host's containers while `featureDetails` is given.
 * Without a host, tracks show details in their own windows. Details go with their track: a
 * removed track's are forgotten, as is every track's when the browser gets another track store,
 * so a track added later with the same ID starts with none. Memoized, so the canvas's renders,
 * such as on every pan, skip it while the host is unchanged.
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
  const forget = useFeatureDetailsStore((state) => state.forget);
  useEffect(() => {
    forget();
    return useTrackStore.subscribe((state) =>
      forget((trackId) => state.getTrack(trackId) !== undefined),
    );
  }, [useTrackStore, forget]);

  if (!host) return null;
  return [...host.containers].map(([trackId, container]) =>
    createPortal(<HostDetails trackId={trackId} />, container, trackId),
  );
});

/** A host container's content: the track's last shown details, while the track exists. */
function HostDetails({ trackId }: { trackId: string }) {
  const { useTrackStore } = useGenomeBrowser();
  const exists = useTrackStore((state) => state.getTrack(trackId) !== undefined);
  const details = useFeatureDetailsStore((state) => state.details.get(trackId));
  if (!exists) return null;
  if (!details)
    return (
      <Typography variant="body2" color="text.secondary">
        Select a feature in this track to see its details.
      </Typography>
    );
  return <Fragment key={details.version}>{details.content}</Fragment>;
}
