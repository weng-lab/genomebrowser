"use client";

import Stack from "@mui/material/Stack";
import type { TrackStoreInstance } from "@weng-lab/genomebrowser";
import { useEffect, useRef, useState } from "react";
import { useStore } from "zustand";
import { CheckboxField } from "../../../shared/ui/CheckboxField";
import { DialogForm } from "../../../shared/ui/DialogForm";
import { InlineAlert } from "../../../shared/ui/InlineAlert";
import { ModalDialog } from "../../../shared/ui/ModalDialog";
import { SelectField } from "../../../shared/ui/SelectField";
import { TextField } from "../../../shared/ui/TextField";
import { useCollections } from "../CollectionsProvider";
import { defaultCollectionName } from "../schema";
import type { NewTrack } from "../schema";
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
  // The save in progress. Every way of closing stops it before it reaches the server, since the
  // content stays mounted while the dialog fades out.
  const pending = useRef<AbortController>(undefined);
  const close = () => {
    pending.current?.abort();
    onClose();
  };
  useEffect(() => () => pending.current?.abort(), []);
  useEffect(() => {
    if (!open) {
      pending.current?.abort();
    }
  }, [open]);
  const startSave = () => {
    pending.current = new AbortController();
    return pending.current.signal;
  };
  return (
    <ModalDialog open={open} onClose={close}>
      {/* The dialog unmounts its content once closed, so each opening starts afresh. */}
      <SaveForm trackStore={trackStore} startSave={startSave} onClose={close} />
    </ModalDialog>
  );
}

const newTarget = "new";
const defaultTarget = "default";

type SaveFormProps = {
  trackStore: TrackStoreInstance;
  /** Starts a save, returning the signal that closing the dialog aborts. */
  startSave: () => AbortSignal;
  onClose: () => void;
};

function SaveForm({ trackStore, startSave, onClose }: SaveFormProps) {
  const loadLibrary = useCollections((state) => state.loadLibrary);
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
  const [error, setError] = useState<string>();
  const chosen = tracks.filter(({ base }) => !unchecked.has(base.id));
  const naming = target === newTarget;
  // Saving looks for each track's file among the Library's, so load them while the user chooses.
  useEffect(() => void loadLibrary(), [loadLibrary]);

  const save = async () => {
    const signal = startSave();
    setSaving(true);
    setError(undefined);
    let saved = false;
    try {
      // A track loaded from the Library records it, as a copy made on the Collections page does,
      // so saving waits for every Library collection and stops if any can't load.
      const libraryTracks = await loadLibrary();
      if (signal.aborted) {
        return;
      }
      if (!libraryTracks) {
        setError("Couldn’t check which tracks came from the Library. Try again.");
        return;
      }
      const library = new Map(libraryTracks.map(({ id, entry }) => [trackFile(entry), id]));
      const copies = chosen.map((track): NewTrack => {
        const origin = library.get(trackFile(track));
        return { entry: entryFromTrack(track), ...(origin && { origin }) };
      });
      saved = naming
        ? (await createCollection(name.trim(), copies)) !== undefined
        : await addTracks(target === defaultTarget ? undefined : target, copies);
    } finally {
      setSaving(false);
    }
    if (saved) {
      onClose();
    }
  };

  const options = [
    // Kept while chosen, as saving makes the default collection before the dialog closes.
    ...(!existingDefault || target === defaultTarget
      ? [{ value: defaultTarget, label: defaultCollectionName }]
      : []),
    ...collections.map(({ id, name: collectionName }) => ({ value: id, label: collectionName })),
    { value: newTarget, label: "New collection…" },
  ];

  return (
    <DialogForm
      title="Save session tracks"
      description="Copies of the tracks go to the collection, with their settings. Later changes to either stay separate."
      submitLabel={chosen.length === 1 ? "Save 1 track" : `Save ${chosen.length} tracks`}
      submitDisabled={chosen.length === 0 || (naming && !name.trim())}
      submitting={saving}
      onSubmit={() => {
        // oxlint-disable-next-line typescript/no-floating-promises -- Collections operations report failures in the notice and always resolve.
        void save();
      }}
      onCancel={onClose}
    >
      {error && <InlineAlert severity="error">{error}</InlineAlert>}
      <SelectField label="Collection" value={target} options={options} onChange={setTarget} />
      {naming && (
        <TextField
          label="Collection name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          slotProps={{ htmlInput: { maxLength: 200 } }}
        />
      )}
      <Stack>
        {tracks.map(({ base }) => (
          <CheckboxField
            key={base.id}
            label={base.title}
            checked={!unchecked.has(base.id)}
            onChange={(checked) => {
              const next = new Set(unchecked);
              if (checked) {
                next.delete(base.id);
              } else {
                next.add(base.id);
              }
              setUnchecked(next);
            }}
          />
        ))}
      </Stack>
    </DialogForm>
  );
}
