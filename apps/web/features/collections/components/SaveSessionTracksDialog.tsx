"use client";

import Button from "@mui/material/Button";
import Checkbox from "@mui/material/Checkbox";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogContentText from "@mui/material/DialogContentText";
import DialogTitle from "@mui/material/DialogTitle";
import FormControlLabel from "@mui/material/FormControlLabel";
import MenuItem from "@mui/material/MenuItem";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import type { TrackStoreInstance } from "@weng-lab/genomebrowser";
import { useState } from "react";
import { useStore } from "zustand";
import { useCollections } from "../CollectionsProvider";
import { libraryTracks } from "../library";
import { defaultCollectionName, type NewTrack } from "../schema";
import { entryFromTrack, trackFile } from "../views";

type SaveSessionTracksDialogProps = {
  open: boolean;
  trackStore: TrackStoreInstance;
  onClose: () => void;
};

/**
 * Saves copies of the open session's tracks to a collection: an existing one, the default
 * collection, or a new one. Tracks without a file, such as the ruler, are left out.
 */
export function SaveSessionTracksDialog({
  open,
  trackStore,
  onClose,
}: SaveSessionTracksDialogProps) {
  return (
    <Dialog open={open} onClose={onClose} maxWidth="xs" fullWidth>
      {/* The dialog unmounts its content once closed, so each opening starts afresh. */}
      <SaveForm trackStore={trackStore} onClose={onClose} />
    </Dialog>
  );
}

const newTarget = "new";
const defaultTarget = "default";

function SaveForm({ trackStore, onClose }: Omit<SaveSessionTracksDialogProps, "open">) {
  const assembly = useCollections((state) => state.assembly);
  const collections = useCollections((state) => state.collections);
  const createCollection = useCollections((state) => state.createCollection);
  const addTracks = useCollections((state) => state.addTracks);
  const all = useStore(trackStore, (state) => state.tracks);
  const tracks = all.filter((track) => trackFile(track) !== undefined);
  const [unchecked, setUnchecked] = useState<ReadonlySet<string>>(new Set());
  const existingDefault = collections.find(({ isDefault }) => isDefault);
  const [target, setTarget] = useState(existingDefault?.id ?? defaultTarget);
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);
  const chosen = tracks.filter(({ base }) => !unchecked.has(base.id));
  const naming = target === newTarget;

  const save = async () => {
    // A track loaded from the Library records it, as a copy made on the Collections page does.
    const library = new Map(libraryTracks(assembly).map(({ id, entry }) => [trackFile(entry), id]));
    const copies = chosen.map((track): NewTrack => {
      const origin = library.get(trackFile(track));
      return { entry: entryFromTrack(track), ...(origin && { origin }) };
    });
    setSaving(true);
    let saved = false;
    try {
      saved = naming
        ? (await createCollection(name.trim(), copies)) !== undefined
        : await addTracks(target === defaultTarget ? undefined : target, copies);
    } finally {
      setSaving(false);
    }
    if (saved) onClose();
  };

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        // oxlint-disable-next-line typescript/no-floating-promises -- Collections operations report failures in the notice and always resolve.
        void save();
      }}
    >
      <DialogTitle>Save session tracks</DialogTitle>
      <DialogContent>
        <DialogContentText sx={{ mb: 2 }}>
          Copies of the tracks go to the collection, with their settings. Later changes to either
          stay separate.
        </DialogContentText>
        <Stack spacing={2}>
          <TextField
            select
            size="small"
            label="Collection"
            value={target}
            onChange={(event) => setTarget(event.target.value)}
          >
            {/* Kept while chosen, as saving makes the default collection before the dialog closes. */}
            {(!existingDefault || target === defaultTarget) && (
              <MenuItem value={defaultTarget}>{defaultCollectionName}</MenuItem>
            )}
            {collections.map(({ id, name: collectionName }) => (
              <MenuItem key={id} value={id}>
                {collectionName}
              </MenuItem>
            ))}
            <MenuItem value={newTarget}>New collection…</MenuItem>
          </TextField>
          {naming && (
            <TextField
              size="small"
              label="Collection name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              slotProps={{ htmlInput: { maxLength: 200 } }}
            />
          )}
          <Stack>
            {tracks.map(({ base }) => (
              <FormControlLabel
                key={base.id}
                label={base.title}
                control={
                  <Checkbox
                    size="small"
                    checked={!unchecked.has(base.id)}
                    onChange={(event) => {
                      const next = new Set(unchecked);
                      if (event.target.checked) next.delete(base.id);
                      else next.add(base.id);
                      setUnchecked(next);
                    }}
                  />
                }
              />
            ))}
          </Stack>
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2.5 }}>
        <Button onClick={onClose}>Cancel</Button>
        <Button
          type="submit"
          variant="contained"
          disabled={saving || chosen.length === 0 || (naming && !name.trim())}
        >
          {chosen.length === 1 ? "Save 1 track" : `Save ${chosen.length} tracks`}
        </Button>
      </DialogActions>
    </form>
  );
}
