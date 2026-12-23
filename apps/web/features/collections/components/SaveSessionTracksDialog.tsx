"use client";

import CreateNewFolderOutlined from "@mui/icons-material/CreateNewFolderOutlined";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import type { TrackStoreInstance } from "@weng-lab/genomebrowser";
import { useState } from "react";
import { useStore } from "zustand";
import { CheckboxField } from "../../../shared/ui/CheckboxField";
import { DialogForm } from "../../../shared/ui/DialogForm";
import { ModalDialog } from "../../../shared/ui/ModalDialog";
import { SelectField } from "../../../shared/ui/SelectField";
import { TextField } from "../../../shared/ui/TextField";
import { useCollections } from "../CollectionsProvider";
import type { NewTrack } from "../schema";
import { entryFromTrack } from "../trackEntry";
import { trackFile } from "../trackFile";

type SaveSessionTracksDialogProps = {
  open: boolean;
  trackStore: TrackStoreInstance;
  onClose: () => void;
};

/**
 * Saves copies of the open session's tracks to a collection: one of the user's, below its tracks or
 * in place of them, or a new one. Tracks without a file, such as the ruler, are left out.
 */
export function SaveSessionTracksDialog({
  open,
  trackStore,
  onClose,
}: SaveSessionTracksDialogProps) {
  return (
    <ModalDialog open={open} onClose={onClose}>
      {/* The dialog unmounts its content once closed, so each opening starts afresh. */}
      <SaveForm trackStore={trackStore} onClose={onClose} />
    </ModalDialog>
  );
}

const newTarget = "new";

function SaveForm({ trackStore, onClose }: Omit<SaveSessionTracksDialogProps, "open">) {
  const collections = useCollections((state) => state.collections);
  const createCollection = useCollections((state) => state.createCollection);
  const addTracks = useCollections((state) => state.addTracks);
  const replaceTracks = useCollections((state) => state.replaceTracks);
  const all = useStore(trackStore, (state) => state.tracks);
  const tracks = all.filter((track) => trackFile(track) !== undefined);
  const [unchecked, setUnchecked] = useState<ReadonlySet<string>>(new Set());
  const [target, setTarget] = useState(
    () => collections.find(({ builtIn }) => builtIn === "customTracks")?.id ?? newTarget,
  );
  const [replacing, setReplacing] = useState(false);
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);
  const chosen = tracks.filter(({ base }) => !unchecked.has(base.id));
  const naming = target === newTarget;
  // How many tracks the collection holds, which the new ones can replace.
  const held = collections.find(({ id }) => id === target)?.tracks.length ?? 0;

  const save = async () => {
    const copies = chosen.map((track): NewTrack => ({ entry: entryFromTrack(track) }));
    setSaving(true);
    let saved = false;
    try {
      saved = naming
        ? (await createCollection(name.trim(), copies)) !== undefined
        : await (replacing && held > 0 ? replaceTracks : addTracks)(target, copies);
    } finally {
      setSaving(false);
    }
    if (saved) onClose();
  };

  const options = [
    ...collections.map(({ id, name: collectionName }) => ({ value: id, label: collectionName })),
    {
      value: newTarget,
      label: "New collection…",
      icon: <CreateNewFolderOutlined fontSize="small" />,
      divider: true,
    },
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
      <SelectField
        label="Collection"
        value={target}
        options={options}
        onChange={(value) => {
          setTarget(value);
          // Replacing was chosen for the other collection's tracks.
          setReplacing(false);
        }}
      />
      {held > 0 && (
        <Stack>
          <CheckboxField
            label="Replace the tracks already there"
            checked={replacing}
            onChange={setReplacing}
          />
          {replacing && (
            <Typography variant="body2" color="text.secondary">
              {held === 1 ? "The track there goes" : `The ${held} tracks there go`} to Recently
              deleted.
            </Typography>
          )}
        </Stack>
      )}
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
              if (checked) next.delete(base.id);
              else next.add(base.id);
              setUnchecked(next);
            }}
          />
        ))}
      </Stack>
    </DialogForm>
  );
}
