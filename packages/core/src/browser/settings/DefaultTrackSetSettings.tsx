import { useEffect, useState } from "react";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import { useGenomeBrowser, useTrackMutationGate } from "../state/browserContextState";
import { getTrackSet } from "../state/trackSets";
import { TrackSetSettingsFields } from "./TrackSetSettingsFields";
import { TrackSetSettingsModal } from "./TrackSetSettingsModal";
import type { SettingsPosition } from "./types";

/** Built-in track-set settings, mounted by the browser. */
export function DefaultTrackSetSettings({
  trackSetId,
  position,
  closeSettings,
}: {
  trackSetId: string;
  position: SettingsPosition;
  closeSettings: () => void;
}) {
  const { useTrackStore } = useGenomeBrowser();
  const trackSet = useTrackStore((state) => getTrackSet(trackSetId, state.trackSets));
  const removeTrackSet = useTrackStore((state) => state.ungroupTrackSet);
  const { isInteractionBlocked, runTrackMutation } = useTrackMutationGate();
  const [error, setError] = useState("");

  useEffect(() => {
    const closeIfRemoved = () => {
      if (!getTrackSet(trackSetId, useTrackStore.getState().trackSets)) closeSettings();
    };
    // Observe removal even when React batches it with creation of a set reusing the ID.
    const unsubscribe = useTrackStore.subscribe(closeIfRemoved);
    closeIfRemoved();
    return unsubscribe;
  }, [useTrackStore, trackSetId, closeSettings]);

  if (!trackSet) return null;

  return (
    <TrackSetSettingsModal title={trackSet.title} position={position} closeSettings={closeSettings}>
      <TrackSetSettingsFields trackSetId={trackSet.id} />
      {error && <Alert severity="error">{error}</Alert>}
      <Box sx={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 1 }}>
        <Button
          size="small"
          title="Keep all member tracks as standalone tracks"
          disabled={isInteractionBlocked}
          onClick={() => {
            const result = runTrackMutation(() => removeTrackSet(trackSet.id));
            setError(result.ok ? "" : result.error);
          }}
        >
          Remove track set
        </Button>
        <Button size="small" onClick={closeSettings}>
          Close
        </Button>
      </Box>
    </TrackSetSettingsModal>
  );
}
