import { useMemo, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import Accordion from "@mui/material/Accordion";
import AccordionDetails from "@mui/material/AccordionDetails";
import AccordionSummary from "@mui/material/AccordionSummary";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Checkbox from "@mui/material/Checkbox";
import FormControlLabel from "@mui/material/FormControlLabel";
import MenuItem from "@mui/material/MenuItem";
import Switch from "@mui/material/Switch";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import SvgIcon from "@mui/material/SvgIcon";
import type { TrackMutationResult } from "../../modules/types";
import { useGenomeBrowser, useTrackMutationGate } from "../state/browserContextState";
import { getTrackSet } from "../state/trackSets";
import { TrackSettingsPanel } from "./TrackSettingsPanel";
import { TrackSettingsSection } from "./TrackSettingsSection";
import { TrackSetSortControls } from "./TrackSetSortControls";

/**
 * A track set's settings: whether it shows, whether tracks may move in or out, its children's
 * display mode, sorting, and each child's visibility and settings. Edits made in a child's
 * settings that apply to every track of its type apply only to the set's tracks. The browser's
 * window and a host's pane both show them. A track set that no longer exists shows nothing.
 */
export function TrackSetSettingsFields({ trackSetId }: { trackSetId: string }) {
  const { useTrackStore } = useGenomeBrowser();
  const trackSet = useTrackStore((state) => getTrackSet(trackSetId, state.trackSets));
  const order = useTrackStore((state) => state.order);
  const update = useTrackStore((state) => state.updateTrackSet);
  const { isInteractionBlocked, runTrackMutation } = useTrackMutationGate();
  const [error, setError] = useState("");
  const members = useMemo(() => new Set(trackSet?.trackIds), [trackSet]);
  const childIds = useMemo(() => order.filter((id) => members.has(id)), [order, members]);
  if (!trackSet) {
    return null;
  }

  const report = (result: TrackMutationResult) => setError(result.ok ? "" : result.error);

  // Parent and child visibility stay available while loading so users can pause requests.
  return (
    // One column that may shrink to a narrow host's width, below its content's widest row.
    <Box sx={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: "12px" }}>
      {error && <Alert severity="error">{error}</Alert>}
      <TrackSettingsSection title="Track set">
        <FormControlLabel
          label="Show track set"
          control={
            <Switch
              checked={trackSet.visible}
              onChange={(_, visible) => report(update(trackSet.id, { visible }))}
            />
          }
        />
        <FormControlLabel
          label="Allow moving tracks into or out of this set"
          control={
            <Switch
              checked={trackSet.allowTrackTransfer !== false}
              disabled={isInteractionBlocked}
              onChange={(_, allowTrackTransfer) =>
                report(runTrackMutation(() => update(trackSet.id, { allowTrackTransfer })))
              }
            />
          }
        />
        <TrackSetDisplay trackSetId={trackSet.id} />
      </TrackSettingsSection>
      <TrackSettingsSection title="Tracks">
        <Typography variant="body2" color="text.secondary">
          {trackSet.visible
            ? "Hide the track set to pause its data requests."
            : "Checked tracks will appear when you turn on Show track set."}
        </Typography>
        <TrackSetSortControls trackSet={trackSet} />
        {childIds.map((id) => (
          <TrackSetChild
            key={id}
            trackId={id}
            scopeTrackIds={trackSet.trackIds}
            parentVisible={trackSet.visible}
          />
        ))}
      </TrackSettingsSection>
    </Box>
  );
}

function TrackSetDisplay({ trackSetId }: { trackSetId: string }) {
  const { useTrackStore, useBrowserStore } = useGenomeBrowser();
  const trackSet = useTrackStore((state) => getTrackSet(trackSetId, state.trackSets));
  const registry = useTrackStore((state) => state.registry);
  const members = useMemo(() => new Set(trackSet?.trackIds), [trackSet]);
  const types = useTrackStore(
    useShallow((state) =>
      state.tracks.filter((track) => members.has(track.base.id)).map((track) => track.type),
    ),
  );
  const displays = useTrackStore(
    useShallow((state) =>
      state.tracks.filter((track) => members.has(track.base.id)).map((track) => track.base.display),
    ),
  );
  const busy = useBrowserStore((state) => state.isLoading);
  const update = useTrackStore((state) => state.updateTrackSetDisplay);
  const [error, setError] = useState("");
  const supported = useMemo(() => {
    const lists = types.map((type) => registry.get(type).displays);
    return lists[0]?.filter((mode) => lists.every((list) => list.includes(mode))) ?? [];
  }, [types, registry]);
  const value = displays.every((mode) => mode === displays[0]) ? (displays[0] ?? "") : "";
  return (
    <TextField
      select
      fullWidth
      size="small"
      label="Display all children"
      value={value}
      disabled={busy || !supported.length}
      error={!!error}
      helperText={error || "Only modes supported by every child are shown."}
      onChange={(event) => {
        const result = update(trackSetId, event.target.value);
        setError(result.ok ? "" : result.error);
      }}
    >
      {value === "" && (
        <MenuItem value="" disabled>
          Mixed
        </MenuItem>
      )}
      {supported.map((mode) => (
        <MenuItem key={mode} value={mode}>
          {mode}
        </MenuItem>
      ))}
    </TextField>
  );
}
function TrackSetChild({
  trackId,
  scopeTrackIds,
  parentVisible,
}: {
  trackId: string;
  scopeTrackIds: readonly string[];
  parentVisible: boolean;
}) {
  const { useTrackStore, useBrowserStore } = useGenomeBrowser();
  const title = useTrackStore((state) => state.getTrack(trackId)?.base.title);
  const showWithSet = useTrackStore((state) => !state.hiddenTrackIds.includes(trackId));
  const setVisibility = useTrackStore((state) => state.setTrackVisibility);
  const busy = useBrowserStore((state) => state.isLoading);
  return (
    <Box sx={{ display: "flex", gap: 1, alignItems: "flex-start" }}>
      <Checkbox
        sx={{ mt: 0.5 }}
        checked={showWithSet}
        slotProps={{
          input: {
            "aria-label": parentVisible
              ? `Show ${title}`
              : `Show ${title} when the track set is shown`,
          },
        }}
        onChange={(_, checked) => setVisibility(trackId, checked)}
      />
      <Accordion disableGutters sx={{ flex: 1, minWidth: 0 }}>
        <AccordionSummary
          expandIcon={
            <SvgIcon>
              <path d="M7.41 8.59 12 13.17l4.59-4.58L18 10l-6 6-6-6z" />
            </SvgIcon>
          }
        >
          <Typography variant="body2">{title}</Typography>
        </AccordionSummary>
        <AccordionDetails>
          <fieldset disabled={busy} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
            <TrackSettingsPanel trackId={trackId} scopeTrackIds={scopeTrackIds} />
          </fieldset>
        </AccordionDetails>
      </Accordion>
    </Box>
  );
}
