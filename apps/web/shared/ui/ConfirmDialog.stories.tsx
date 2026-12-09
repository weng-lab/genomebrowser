import Stack from "@mui/material/Stack";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { fn } from "storybook/test";
import { Button } from "./Button";
import { ConfirmDialog } from "./ConfirmDialog";

function ConfirmDialogExamples() {
  const [open, setOpen] = useState<"primary" | "danger" | "alternative" | "secondary">();
  const close = () => setOpen(undefined);

  return (
    <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
      <Button variant="secondary" onClick={() => setOpen("primary")}>
        Primary confirm
      </Button>
      <Button variant="secondary" onClick={() => setOpen("danger")}>
        Danger confirm
      </Button>
      <Button variant="secondary" onClick={() => setOpen("alternative")}>
        With narrower delete
      </Button>
      <Button variant="secondary" onClick={() => setOpen("secondary")}>
        With extra action
      </Button>

      <ConfirmDialog
        open={open === "primary"}
        title="Switch sessions?"
        text="Your agent is still working. Switching sessions will stop it."
        cancelLabel="Stay"
        confirmLabel="Switch"
        onConfirm={fn()}
        onClose={close}
      />
      <ConfirmDialog
        open={open === "danger"}
        title="Delete all regions?"
        text="Every saved region, its highlight, and every group will be removed from this session."
        confirmLabel="Delete all"
        tone="danger"
        onConfirm={fn()}
        onClose={close}
      />
      <ConfirmDialog
        open={open === "alternative"}
        title="Delete all sessions?"
        text="Every saved session will be deleted, including the one open in the browser."
        confirmLabel="Delete all"
        tone="danger"
        alternative={{ label: "Delete all but current", onConfirm: fn() }}
        onConfirm={fn()}
        onClose={close}
      />
      <ConfirmDialog
        open={open === "secondary"}
        title="Changes not saved"
        text="The open session's latest changes could not be saved. Stay to keep them, or discard them and continue."
        cancelLabel="Stay"
        secondaryAction={{ label: "Try again", onClick: fn() }}
        confirmLabel="Discard changes"
        tone="danger"
        onConfirm={fn()}
        onClose={close}
      />
    </Stack>
  );
}

const meta = {
  title: "Overlays/ConfirmDialog",
  component: ConfirmDialogExamples,
} satisfies Meta<typeof ConfirmDialogExamples>;

export default meta;

export const Variants: StoryObj<typeof meta> = {};
