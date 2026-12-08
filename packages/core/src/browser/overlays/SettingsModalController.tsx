import { useLayoutEffect } from "react";
import { createPortal } from "react-dom";
import { DefaultSettingsModal } from "../settings/DefaultSettingsModal";
import { DefaultTrackSetSettings } from "../settings/DefaultTrackSetSettings";
import { TrackSettingsFields } from "../settings/TrackSettingsFields";
import { TrackSettingsPane } from "../settings/TrackSettingsPane";
import type { TrackSettingsHost } from "../settings/types";
import { useGenomeBrowser, useSettingsStore } from "../state/browserContextState";

/**
 * Shows settings: a track set's in the browser's window, and a track's in the window too,
 * unless `trackSettings` shows them in the host's containers instead.
 */
export function SettingsModalController({ trackSettings }: { trackSettings?: TrackSettingsHost }) {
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
  const setShownInHost = useSettingsStore((state) => state.setShownInHost);
  const shownInHost = trackSettings?.shownTrackId;
  useLayoutEffect(() => {
    setShownInHost(shownInHost);
    return () => setShownInHost(undefined);
  }, [shownInHost, setShownInHost]);

  return (
    <>
      {trackSetId && (
        <DefaultTrackSetSettings
          key={trackSetId}
          trackSetId={trackSetId}
          position={position}
          closeSettings={closeSettings}
        />
      )}
      {trackSettings
        ? [...trackSettings.containers].map(([id, container]) =>
            createPortal(<TrackSettingsPane trackId={id} />, container, id),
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
