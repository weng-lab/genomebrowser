import { TrackDownloadControls } from "../download/TrackDownloadControls";
import { useGenomeBrowser, useRegistry, useTrackMutationGate } from "../state/browserContextState";
import { TrackMetadataControls } from "./metadata/TrackMetadataControls";
import { TrackSettingsPanel } from "./TrackSettingsPanel";

/**
 * A track's settings: its module's settings, its metadata, and its image download, disabled
 * while interactions are blocked. The browser's window and a host's pane both show them.
 */
export function TrackSettingsFields({ trackId }: { trackId: string }) {
  const { useTrackStore } = useGenomeBrowser();
  const trackType = useTrackStore((state) => state.getTrack(trackId)?.type);
  const registry = useRegistry();
  const { isInteractionBlocked } = useTrackMutationGate();
  if (!trackType) {
    return null;
  }

  let hasModuleSettings: boolean;
  try {
    hasModuleSettings = registry.get(trackType).settingsComponent !== undefined;
  } catch (error) {
    return <div>{error instanceof Error ? error.message : "No settings available"}</div>;
  }

  return (
    <fieldset
      key={trackId}
      disabled={isInteractionBlocked}
      style={{ border: 0, display: "grid", gap: "12px", margin: 0, minWidth: 0, padding: 0 }}
    >
      {hasModuleSettings ? <TrackSettingsPanel trackId={trackId} /> : null}
      <TrackMetadataControls trackId={trackId} />
      <TrackDownloadControls trackId={trackId} />
    </fieldset>
  );
}
