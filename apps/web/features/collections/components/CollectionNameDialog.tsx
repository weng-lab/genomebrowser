"use client";

import { useState } from "react";
import { DialogForm } from "../../../shared/ui/DialogForm";
import { ModalDialog } from "../../../shared/ui/ModalDialog";
import { TextField } from "../../../shared/ui/TextField";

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
    <ModalDialog open={open} onClose={onClose}>
      {/* The dialog unmounts its content once closed, so each opening starts from the default. */}
      <NameForm {...props} onClose={onClose} />
    </ModalDialog>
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
    if (saved) {
      onClose();
    }
  };
  return (
    <DialogForm
      title={title}
      description={text}
      submitLabel={confirmLabel}
      submitDisabled={!name.trim()}
      submitting={saving}
      onSubmit={() => {
        if (name.trim()) {
          // oxlint-disable-next-line typescript/no-floating-promises -- Collections operations report failures in the notice and always resolve.
          void save();
        }
      }}
      onCancel={onClose}
    >
      <TextField
        // oxlint-disable-next-line jsx-a11y/no-autofocus -- The dialog opens to type a name.
        autoFocus
        label="Collection name"
        value={name}
        onChange={(event) => setName(event.target.value)}
        slotProps={{ htmlInput: { maxLength: 200 } }}
      />
    </DialogForm>
  );
}
