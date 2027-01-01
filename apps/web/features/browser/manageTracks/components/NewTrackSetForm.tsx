"use client";

import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import { useId, useState } from "react";
import { CheckboxField } from "../../../../shared/ui/CheckboxField";
import { FormCard, FormCardActions } from "../../../../shared/ui/FormCard";
import { TextField } from "../../../../shared/ui/TextField";

/** A track the new set can start with: its ID and title. */
export type TrackSetCandidate = { id: string; title: string };

type NewTrackSetFormProps = {
  id: string;
  /** The title the set takes when the field is left blank. */
  defaultTitle: string;
  /** The tracks it can start with, in browser order. */
  candidates: readonly TrackSetCandidate[];
  /** The IDs of the candidates checked when it opens. */
  initialTrackIds: readonly string[];
  /** Creates the set, or returns why it could not, which the form shows, staying open. */
  onCreate: (set: { title: string; trackIds: string[] }) => string | undefined;
  onCancel: () => void;
};

/** Manage tracks' form for a new track set: an optional title and the tracks it groups. */
export function NewTrackSetForm({
  id,
  defaultTitle,
  candidates,
  initialTrackIds,
  onCreate,
  onCancel,
}: NewTrackSetFormProps) {
  const [title, setTitle] = useState("");
  const [checked, setChecked] = useState(() => new Set(initialTrackIds));
  const [error, setError] = useState<string>();
  const errorId = useId();
  // In browser order, whatever order they were checked in.
  const trackIds = candidates.filter((track) => checked.has(track.id)).map(({ id }) => id);
  const toggle = (trackId: string) => {
    const next = new Set(checked);
    if (!next.delete(trackId)) next.add(trackId);
    setChecked(next);
  };

  return (
    <FormCard
      id={id}
      label="New track set"
      onSubmit={() => setError(onCreate({ title: title.trim() || defaultTitle, trackIds }))}
      describedBy={error ? errorId : undefined}
      onCancel={onCancel}
    >
      <TextField
        label="Track set name (optional)"
        placeholder={defaultTitle}
        value={title}
        onChange={(event) => setTitle(event.target.value)}
        size="small"
        fullWidth
        // oxlint-disable-next-line jsx-a11y/no-autofocus -- The form opens, from the user's click, to name the set.
        autoFocus
        slotProps={{ inputLabel: { shrink: true } }}
      />
      {candidates.length > 0 ? (
        <Box component="fieldset" sx={{ m: 0, p: 0, border: 0, minWidth: 0 }}>
          <Typography component="legend" variant="body2" sx={{ p: 0, mb: 1 }}>
            Tracks in the set
          </Typography>
          {/* A long list scrolls, so the form stays short. */}
          <Box
            sx={{
              display: "flex",
              flexDirection: "column",
              maxHeight: 220,
              overflowY: "auto",
              py: 0.5,
              border: 1,
              borderColor: "divider",
              borderRadius: 2,
              bgcolor: "background.paper",
            }}
          >
            {candidates.map((track) => (
              <CheckboxField
                key={track.id}
                checked={checked.has(track.id)}
                onChange={() => toggle(track.id)}
                label={
                  <Typography variant="body2" noWrap>
                    {track.title}
                  </Typography>
                }
                slotProps={{ typography: { component: "div", sx: { minWidth: 0 } } }}
                sx={{ mx: 0, px: 0.5, gap: 0.5, alignItems: "center", minWidth: 0 }}
              />
            ))}
          </Box>
        </Box>
      ) : (
        <Typography variant="body2" color="text.secondary">
          Every track is in a set already. Take tracks out of their sets to group them anew.
        </Typography>
      )}
      {error ? (
        <Typography id={errorId} role="alert" variant="body2" color="error">
          {error}
        </Typography>
      ) : null}
      <FormCardActions submitLabel="Create set" onCancel={onCancel} align="end" />
    </FormCard>
  );
}
