import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { fn } from "storybook/test";
import { Button } from "./Button";
import { DialogForm } from "./DialogForm";
import { ModalDialog } from "./ModalDialog";
import { TextField } from "./TextField";

function DialogFormExample({ submitting = false }: { submitting?: boolean }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        Open form dialog
      </Button>
      <ModalDialog open={open} onClose={() => setOpen(false)} maxWidth="xs">
        <DialogForm
          title="New collection"
          description="Name your collection. Then add tracks to it, or copy them here from the Library."
          submitLabel="Create collection"
          submitDisabled={!name.trim()}
          submitting={submitting}
          onSubmit={() => {
            fn()();
            setOpen(false);
          }}
          onCancel={() => setOpen(false)}
        >
          <TextField
            label="Collection name"
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </DialogForm>
      </ModalDialog>
    </>
  );
}

const meta = {
  title: "Overlays/DialogForm",
  component: DialogFormExample,
} satisfies Meta<typeof DialogFormExample>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Submitting: Story = {
  args: { submitting: true },
};
