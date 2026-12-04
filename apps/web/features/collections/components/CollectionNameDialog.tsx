"use client";

import Button from "@mui/material/Button";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogContentText from "@mui/material/DialogContentText";
import DialogTitle from "@mui/material/DialogTitle";
import TextField from "@mui/material/TextField";
import { useState } from "react";

type CollectionNameDialogProps = {
  open: boolean;
  title: string;
  text: string;
  /** The name the field starts with. */
  defaultName?: string;
  confirmLabel: string;
  /** Saves the name, resolving whether it was saved. The dialog stays open until then. */
  onConfirm: (name: string) => Promise<boolean>;
  onClose: () => void;
};

/** Asks for a collection's name, to create or rename it. */
export function CollectionNameDialog({ open, onClose, ...props }: CollectionNameDialogProps) {
  return (
    <Dialog open={open} onClose={onClose} maxWidth="xs" fullWidth>
      {/* The dialog unmounts its content once closed, so each opening starts from the default. */}
      <NameForm {...props} onClose={onClose} />
    </Dialog>
  );
}

function NameForm({
  title,
  text,
  defaultName = "",
  confirmLabel,
  onConfirm,
  onClose,
}: Omit<CollectionNameDialogProps, "open">) {
  const [name, setName] = useState(defaultName);
  const [saving, setSaving] = useState(false);
  const save = async () => {
    setSaving(true);
    let saved = false;
    try {
      saved = await onConfirm(name.trim());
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
        if (name.trim()) void save();
      }}
    >
      <DialogTitle>{title}</DialogTitle>
      <DialogContent>
        <DialogContentText sx={{ mb: 2 }}>{text}</DialogContentText>
        <TextField
          // oxlint-disable-next-line jsx-a11y/no-autofocus -- The dialog opens to type a name.
          autoFocus
          fullWidth
          size="small"
          label="Collection name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          slotProps={{ htmlInput: { maxLength: 200 } }}
        />
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2.5 }}>
        <Button onClick={onClose}>Cancel</Button>
        <Button type="submit" variant="contained" disabled={!name.trim() || saving}>
          {confirmLabel}
        </Button>
      </DialogActions>
    </form>
  );
}
