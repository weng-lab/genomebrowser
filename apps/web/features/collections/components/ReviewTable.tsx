"use client";

import DeleteOutline from "@mui/icons-material/DeleteOutline";
import Box from "@mui/material/Box";
import { alpha } from "@mui/material/styles";
import Typography from "@mui/material/Typography";
import { useCallback, useState } from "react";
import { Button } from "../../../shared/ui/Button";
import { IconButton } from "../../../shared/ui/IconButton";
import type { TableField, TrackTableRow } from "../tableRows";
import { BarButton, BarDivider, SelectionToolbar } from "./SelectionToolbar";
import { SelectionEdits } from "./TrackEditControls";
import { TrackTable, type TrackTableEditing } from "./TrackTable";

/**
 * Tracks to review before they're added, which stay in place whatever their status: each shows
 * whether it's checked and ready, or why it needs attention, and a filter shows only those that
 * do, keeping each in place while it's fixed. Selected rows change together from the bar that takes
 * the summary's place.
 *
 * The table is as tall as its container lets it be, such as a dialog at its tallest.
 */
export function ReviewTable({
  rows,
  fields,
  editing,
  selected,
  onSelect,
  onRemove,
}: {
  rows: readonly TrackTableRow[];
  fields: readonly TableField[];
  editing: TrackTableEditing;
  selected: readonly string[];
  onSelect: (ids: string[]) => void;
  onRemove: (ids: readonly string[]) => void;
}) {
  // The rows that have needed attention since the filter for them was turned on, which it keeps
  // showing while they're fixed; undefined while every row shows.
  const [attention, setAttention] = useState<ReadonlySet<string>>();
  const failing = rows.filter(({ status }) => status.kind === "error").map(({ id }) => id);
  const failed = failing.length;
  const ready = rows.filter(({ status }) => status.kind === "ready").length;
  const checking = rows.length - failed - ready;
  const shown = attention
    ? rows.filter(({ id, status }) => attention.has(id) || status.kind === "error")
    : rows;
  // The filter turns off once its rows are all removed, so none hide behind an empty table.
  if (attention && shown.length === 0) setAttention(undefined);
  else if (attention && failing.some((id) => !attention.has(id)))
    setAttention(new Set([...attention, ...failing]));
  const selecting = new Set(selected);
  const chosen = shown.filter(({ id }) => selecting.has(id));
  const renderActions = useCallback(
    ({ id, title }: TrackTableRow) => (
      <IconButton size="small" label={`Remove ${title}`} onClick={() => onRemove([id])}>
        <DeleteOutline fontSize="small" />
      </IconButton>
    ),
    [onRemove],
  );

  return (
    <Box sx={{ display: "flex", flexDirection: "column", gap: 1, minHeight: 0, flex: "1 1 auto" }}>
      {/* The selected rows' bar takes the summary's place, so the table stays put. */}
      <Box sx={{ display: "flex", alignItems: "center", gap: 1, height: 40, flexShrink: 0 }}>
        {chosen.length > 0 ? (
          <SelectionToolbar
            labelsFrom={700}
            sx={(theme) => ({
              px: 1.5,
              height: 1,
              width: 1,
              borderRadius: 1,
              bgcolor: alpha(theme.palette.primary.main, 0.08),
            })}
          >
            <Typography variant="body2" sx={{ fontWeight: 600, whiteSpace: "nowrap", mr: 1 }}>
              {chosen.length} selected
            </Typography>
            <SelectionEdits
              rows={chosen}
              fields={fields}
              onEdit={editing.onEdit}
              onAddField={editing.onAddField}
            />
            <BarDivider />
            <BarButton
              icon={<DeleteOutline />}
              label="Remove"
              name={`Remove ${chosen.length === 1 ? "track" : "tracks"}`}
              danger
              onClick={() => onRemove(chosen.map(({ id }) => id))}
            />
            <Button size="small" variant="ghost" onClick={() => onSelect([])} sx={{ ml: "auto" }}>
              Clear selection
            </Button>
          </SelectionToolbar>
        ) : (
          <>
            <Typography variant="body2" color="text.secondary" role="status">
              {summary(rows.length, ready, failed, checking)}
            </Typography>
            {(attention || failed > 0) && (
              <Button
                size="small"
                variant="ghost"
                aria-pressed={attention !== undefined}
                onClick={() => setAttention(attention ? undefined : new Set(failing))}
                sx={{ ml: "auto" }}
              >
                {attention ? "Show all tracks" : `Needs attention only (${failed})`}
              </Button>
            )}
          </>
        )}
      </Box>
      {/* A tall start that shrinks to the room left, down to a floor below which the dialog scrolls. */}
      <Box
        sx={{
          display: "flex",
          flexDirection: "column",
          flex: "1 1 auto",
          height: "100vh",
          minHeight: 320,
        }}
      >
        <TrackTable
          label="Tracks to add"
          empty="No tracks to add"
          rows={shown}
          allRows={rows}
          fields={fields}
          editing={editing}
          selected={selected}
          onSelect={onSelect}
          renderActions={renderActions}
          status
          dense
        />
      </Box>
    </Box>
  );
}

const counted = (n: number, noun: string) => `${n} ${noun}${n === 1 ? "" : "s"}`;

/** "7 tracks · 5 ready · 2 need attention", leaving out what's none. */
function summary(total: number, ready: number, failed: number, checking: number) {
  return [
    counted(total, "track"),
    ...(checking > 0 ? [`${checking} checking`] : []),
    ...(ready > 0 ? [`${ready} ready`] : []),
    ...(failed > 0 ? [`${failed} ${failed === 1 ? "needs" : "need"} attention`] : []),
  ].join(" · ");
}
