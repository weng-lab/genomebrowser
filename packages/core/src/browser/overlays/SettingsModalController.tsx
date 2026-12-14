import { useLayoutEffect } from "react";
import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import { DefaultSettingsModal } from "../settings/DefaultSettingsModal";
import { DefaultTrackSetSettings } from "../settings/DefaultTrackSetSettings";
import { TrackSettingsFields } from "../settings/TrackSettingsFields";
import { TrackSetSettingsPane } from "../settings/TrackSetSettingsPane";
import { TrackSettingsPane } from "../settings/TrackSettingsPane";
import type { TrackSetSettingsHost, TrackSettingsHost } from "../settings/types";
import { getTrackSet } from "../state/trackSets";
import { useGenomeBrowser, useSettingsStore } from "../state/browserContextState";

/**
 * Shows settings: a track's and a track set's in the browser's window, unless `trackSettings`
 * or `trackSetSettings` shows them in the host's containers instead.
 */
export function SettingsModalController({
  trackSettings,
  trackSetSettings,
}: {
  trackSettings?: TrackSettingsHost;
  trackSetSettings?: TrackSetSettingsHost;
}) {
  const trackSetId = useSettingsStore((state) => state.trackSetId);
  const trackId = useSettingsStore((state) => state.trackId);
  const position = useSettingsStore((state) => state.position);
  const closeSettings = useSettingsStore((state) => state.closeSettings);
  const { useTrackStore } = useGenomeBrowser();
  // The window closes once its track is gone, such as after the user removes it.
  const trackExists = useTrackStore((state) =>
    trackId ? state.getTrack(trackId) !== undefined : false,
  );
  const setOpenInHost = useSettingsStore((state) => state.setOpenInHost);
  const onOpen = trackSettings?.onOpen;
  // Before the browser paints, so its gears never open the window while a host is given.
  useLayoutEffect(() => {
    setOpenInHost(onOpen);
    return () => setOpenInHost(undefined);
  }, [onOpen, setOpenInHost]);
  const setOpenTrackSetInHost = useSettingsStore((state) => state.setOpenTrackSetInHost);
  const onOpenTrackSet = trackSetSettings?.onOpen;
  // As for tracks: a track set's bracket never opens the window while a host is given.
  useLayoutEffect(() => {
    setOpenTrackSetInHost(onOpenTrackSet);
    return () => setOpenTrackSetInHost(undefined);
  }, [onOpenTrackSet, setOpenTrackSetInHost]);
  const setShownInHost = useSettingsStore((state) => state.setShownInHost);
  const shownInHost = trackSettings?.shownTrackId;
  useLayoutEffect(() => {
    setShownInHost(shownInHost);
    return () => setShownInHost(undefined);
  }, [shownInHost, setShownInHost]);

  return (
    <>
      {trackSetSettings &&
        [...trackSetSettings.containers].map(([id, container]) =>
          createPortal(
            <HostTrackSetPane trackSetId={id} renderPane={trackSetSettings.renderPane} />,
            container,
            `track-set:${id}`,
          ),
        )}
      {trackSetId && !trackSetSettings && (
        <DefaultTrackSetSettings
          key={trackSetId}
          trackSetId={trackSetId}
          position={position}
          closeSettings={closeSettings}
        />
      )}
      {trackSettings
        ? [...trackSettings.containers].map(([id, container]) =>
            createPortal(
              <HostPane trackId={id} renderPane={trackSettings.renderPane} />,
              container,
              id,
            ),
          )
        : !trackSetId &&
          trackId &&
          trackExists && (
            <DefaultSettingsModal
              trackId={trackId}
              position={position}
              closeSettings={closeSettings}
            >
              <TrackSettingsFields trackId={trackId} />
            </DefaultSettingsModal>
          )}
    </>
  );
}

/** A host container's content: the host's pane, or the browser's, while the track exists. */
function HostPane({
  trackId,
  renderPane,
}: {
  trackId: string;
  renderPane: TrackSettingsHost["renderPane"];
}) {
  const { useTrackStore } = useGenomeBrowser();
  const trackExists = useTrackStore((state) => state.getTrack(trackId) !== undefined);
  if (!trackExists) {
    return null;
  }
  return renderPane ? (
    <RenderedPane id={trackId} renderPane={renderPane} />
  ) : (
    <TrackSettingsPane trackId={trackId} />
  );
}

/**
 * The host's pane for a track or track set, called in a component of its own, so hooks the
 * host calls in `renderPane` belong to it and stop when the track goes, rather than changing
 * the caller's hooks.
 */
function RenderedPane({ id, renderPane }: { id: string; renderPane: (id: string) => ReactNode }) {
  return renderPane(id);
}

/** A host container's content for a track set: the host's pane, or the browser's, while it exists. */
function HostTrackSetPane({
  trackSetId,
  renderPane,
}: {
  trackSetId: string;
  renderPane: TrackSetSettingsHost["renderPane"];
}) {
  const { useTrackStore } = useGenomeBrowser();
  const exists = useTrackStore((state) => getTrackSet(trackSetId, state.trackSets) !== undefined);
  if (!exists) {
    return null;
  }
  return renderPane ? (
    <RenderedPane id={trackSetId} renderPane={renderPane} />
  ) : (
    <TrackSetSettingsPane trackSetId={trackSetId} />
  );
}
