"use client";

import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import {
  TrackMetadataEditor,
  TrackSettingsScope,
  metadataFromRows,
  metadataRows,
  type TrackMetadata,
  type TrackMetadataRow,
  type TrackMutationResult,
} from "@weng-lab/genomebrowser";
import { useCallback, useMemo, useState } from "react";
import { InlineAlert } from "../../../shared/ui/InlineAlert";
import { SettingsPaneTheme } from "../../browser/components/SettingsPane";
import { useCollections, usePendingSettings } from "../CollectionsProvider";
import type { TrackEntry } from "../schema";
import type { RowStatus } from "../tableRows";
import { sameJson } from "../trackChanges";
import { entryTrack, type SettingsUpdate } from "../trackEdits";
import { byText } from "../views";
import { RowPanel } from "./RowPanel";
import { TrackSettingsForm } from "./TrackSettingsForm";

/**
 * What a collection track's row opens: every setting its type has, its files, and its metadata.
 * Each change saves on its own; one that couldn't says why, with a way to try it again or go back.
 */
export function CollectionTrackPanel({
  id,
  entry,
  status,
  others,
  onUpdate,
  onMetadata,
  onRetry,
  onRevert,
}: {
  id: string;
  entry: TrackEntry;
  status: RowStatus;
  /** How many other tracks of its type are selected with it. */
  others: number;
  /** Makes a change, to the other selected tracks too when `all`. */
  onUpdate: (update: SettingsUpdate, all: boolean) => TrackMutationResult;
  onMetadata: (metadata: TrackMetadata) => void;
  onRetry: () => void;
  onRevert: () => void;
}) {
  // The same track until the entry changes, as a form drops what's typed for a new one.
  const track = useMemo(() => entryTrack(entry, id), [entry, id]);
  const pending = usePendingSettings();
  const announce = useCollections((state) => state.announce);
  const { title } = entry.base;
  // A file still being checked when the panel closes can fail with no panel to say so.
  const onFailure = useCallback(
    (message: string) => void announce(`${title}: ${message}`, { severity: "error" }),
    [announce, title],
  );
  return (
    <RowPanel
      settings={
        track ? (
          <TrackSettingsScope trackId={id} pending={pending} onFailure={onFailure}>
            <TrackSettingsForm track={track} others={others} onUpdate={onUpdate} />
          </TrackSettingsScope>
        ) : (
          <Typography variant="body2" color="text.secondary">
            This track’s settings can’t be changed here.
          </Typography>
        )
      }
      metadata={<MetadataFields metadata={entry.metadata} onChange={onMetadata} />}
    >
      {status.kind === "error" && (
        <InlineAlert
          severity="error"
          actionLabel="Try again"
          onAction={onRetry}
          secondActionLabel="Revert"
          onSecondAction={onRevert}
        >
          {status.message}
        </InlineAlert>
      )}
    </RowPanel>
  );
}

/** Metadata as the editor's rows, its fields A–Z as the table's columns, as saved ones lose theirs. */
const sortedRows = (metadata: TrackMetadata = {}) =>
  metadataRows(Object.fromEntries(Object.entries(metadata).toSorted(([a], [b]) => byText(a, b))));

/** Whether rows differ only by what's typed in them, rather than by a row, a type, or a choice. */
const onlyTyped = (rows: readonly TrackMetadataRow[], before: readonly TrackMetadataRow[]) =>
  rows.length === before.length &&
  rows.every(
    (row, index) => row.type === before[index].type && row.checked === before[index].checked,
  );

/**
 * A track's metadata, each change of which saves once every field is valid. Typing waits until its
 * field is left, or for Enter: a row that moved in a table grouped or sorted by the field, while
 * it's typed, would take the cursor out of it.
 */
function MetadataFields({
  metadata,
  onChange,
}: {
  metadata: TrackMetadata | undefined;
  onChange: (metadata: TrackMetadata) => void;
}) {
  // The metadata the rows were made from or last saved. When it changes another way, such as from
  // a cell or an undo, they're made again, without what wasn't valid yet.
  const [shown, setShown] = useState(metadata);
  const [rows, setRows] = useState(() => sortedRows(metadata));
  if (!sameJson(metadata ?? {}, shown ?? {})) {
    setShown(metadata);
    setRows(sortedRows(metadata));
  }
  const save = (next: readonly TrackMetadataRow[]) => {
    const result = metadataFromRows(next);
    if (!result.ok || sameJson(result.metadata, metadata ?? {})) return;
    setShown(result.metadata);
    onChange(result.metadata);
  };
  return (
    // In the settings pane's look, as a heading over its rows with room for their labels.
    <Box
      onBlur={() => save(rows)}
      onKeyDown={(event) => {
        if (event.key === "Enter") save(rows);
      }}
    >
      <SettingsPaneTheme>
        <TrackMetadataEditor
          value={rows}
          onChange={(next) => {
            setRows(next);
            if (!onlyTyped(next, rows)) save(next);
          }}
        />
      </SettingsPaneTheme>
    </Box>
  );
}
