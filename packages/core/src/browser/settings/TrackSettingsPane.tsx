import { useState } from "react";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import type { TrackMutationResult } from "../../modules/types";
import Button from "@mui/material/Button";
import { TrackSettingsFields } from "./TrackSettingsFields";
import { PinGlyph, RemoveGlyph, useTrackSettingsActions } from "./trackSettingsActions";

/**
 * A track's settings in a host's container, such as an app's side panel tab: its pin and
 * remove actions over its settings. The host names the track, as a tab's title does, so the
 * pane has no title of its own. A track that no longer exists shows nothing.
 */
export function TrackSettingsPane({ trackId }: { trackId: string }) {
  const { title, isPinned, pinLabel, isInteractionBlocked, togglePin, remove } =
    useTrackSettingsActions(trackId);
  // Why the last pin or remove did nothing, such as while interactions are blocked.
  const [error, setError] = useState<string>();
  const report = (result: TrackMutationResult) => setError(result.ok ? undefined : result.error);
  if (!title) {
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
          color="error"
          startIcon={<RemoveGlyph />}
          disabled={isInteractionBlocked}
          onClick={() => report(remove())}
        >
          Remove track
        </Button>
      </Box>
      {error && <Alert severity="error">{error}</Alert>}
      <TrackSettingsFields trackId={trackId} />
    </Box>
  );
}
