import { useMemo, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import MenuItem from "@mui/material/MenuItem";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { useGenomeBrowser, useTrackMutationGate } from "../state/browserContextState";
import { isTrackSetPinned } from "../state/trackSets";
import type { TrackSet } from "../state/trackSets";
import { getTrackSortFields } from "../state/trackSort";
import type { TrackSortDirection } from "../state/trackSort";

export function TrackSetSortControls({ trackSet }: { trackSet: TrackSet }) {
  const { useTrackStore } = useGenomeBrowser();
  const members = useMemo(() => new Set(trackSet.trackIds), [trackSet.trackIds]);
  const tracks = useTrackStore(
    useShallow((state) => state.tracks.filter(({ base }) => members.has(base.id))),
  );
  const pinned = useTrackStore((state) =>
    isTrackSetPinned(trackSet, new Set(state.pinnedTrackIds)),
  );
  const sortTrackSet = useTrackStore((state) => state.sortTrackSet);
  const { isInteractionBlocked, runTrackMutation } = useTrackMutationGate();
  const [fieldId, setFieldId] = useState("title");
  const [direction, setDirection] = useState<TrackSortDirection>("ascending");
  const [error, setError] = useState("");
  const fields = getTrackSortFields(tracks);
  const option = fields.find(({ id }) => id === fieldId) ?? fields[0];
  const disabled = isInteractionBlocked || pinned;
  if (tracks.length < 2) {
    return null;
  }

  function sort() {
    const result = runTrackMutation(() => sortTrackSet(trackSet.id, [{ option, direction }]));
    setError(result.ok ? "" : result.error);
  }

  return (
    <Stack spacing={1}>
      {/* Stacks on its own width, not the viewport's, so narrow hosts such as side panels do. */}
      <Box sx={{ containerType: "inline-size", minWidth: 0 }}>
        <Stack
          spacing={1}
          useFlexGap
          sx={{
            flexDirection: "row",
            [`@container (max-width: ${SORT_ROW_STACK_WIDTH})`]: { flexDirection: "column" },
          }}
        >
          <TextField
            select
            fullWidth
            size="small"
            label="Sort by"
            value={option.id}
            onChange={(event) => setFieldId(event.target.value)}
            disabled={disabled}
          >
            {fields.map(({ id, label }) => (
              <MenuItem key={id} value={id}>
                {label}
              </MenuItem>
            ))}
          </TextField>
          <TextField
            select
            size="small"
            label="Direction"
            value={direction}
            onChange={(event) =>
              setDirection(event.target.value === "descending" ? "descending" : "ascending")
            }
            disabled={disabled}
            sx={{ minWidth: 130 }}
          >
            <MenuItem value="ascending">Ascending</MenuItem>
            <MenuItem value="descending">Descending</MenuItem>
          </TextField>
          <Button variant="outlined" onClick={sort} disabled={disabled} sx={{ flexShrink: 0 }}>
            Sort tracks in set
          </Button>
        </Stack>
      </Box>
      {pinned && (
        <Typography variant="caption" color="text.secondary">
          Unpin this track set to sort its tracks.
        </Typography>
      )}
      {error && <Alert severity="error">{error}</Alert>}
    </Stack>
  );
}

/** Below this width, the sort field, direction, and button stack. */
const SORT_ROW_STACK_WIDTH = "28rem";
