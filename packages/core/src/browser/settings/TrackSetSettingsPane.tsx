import { useState } from "react";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import type { TrackMutationResult } from "../../modules/types";
import Button from "@mui/material/Button";
import { TrackSetSettingsFields } from "./TrackSetSettingsFields";
import { PinGlyph, RemoveGlyph, useTrackSetSettingsActions } from "./trackSettingsActions";

/**
 * A track set's settings in a host's container, such as an app's side panel tab: its pin and
 * remove actions over its settings. The host names the track set, so the pane has no title of
 * its own. A track set that no longer exists shows nothing.
 */
export function TrackSetSettingsPane({ trackSetId }: { trackSetId: string }) {
  const { title, isPinned, pinLabel, isInteractionBlocked, togglePin, remove } =
    useTrackSetSettingsActions(trackSetId);
  // Why the last pin or remove did nothing, such as while interactions are blocked.
  const [error, setError] = useState<string>();
  const report = (result: TrackMutationResult) => setError(result.ok ? undefined : result.error);
  if (title === undefined) {
    return null;
  }

  return (
    <Box sx={{ display: "grid", gap: 1.5, minWidth: 0, fontSize: 14 }}>
      <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1 }}>
        <Button
          size="small"
          variant="outlined"
          startIcon={<PinGlyph pinned={isPinned} />}
          aria-pressed={isPinned}
          disabled={isInteractionBlocked}
          onClick={() => report(togglePin())}
        >
          {pinLabel}
        </Button>
        <Button
          size="small"
          variant="outlined"
          title="Keep all member tracks as standalone tracks"
          startIcon={<RemoveGlyph />}
          disabled={isInteractionBlocked}
          onClick={() => report(remove())}
        >
          Remove track set
        </Button>
      </Box>
      {error && <Alert severity="error">{error}</Alert>}
      <TrackSetSettingsFields trackSetId={trackSetId} />
    </Box>
  );
}
