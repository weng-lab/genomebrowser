import type { Meta, StoryObj } from "@storybook/react-vite";
import { useRef, useState } from "react";
import { Button } from "./Button";
import { UndoSnackbar } from "./UndoSnackbar";

function UndoSnackbarExample({
  horizontal,
  action,
}: {
  horizontal?: "left" | "center";
  action?: { label: string; onClick: () => void };
}) {
  const [deleted, setDeleted] = useState<number>();
  const count = useRef(0);
  return (
    <>
      <Button
        variant="secondary"
        onClick={() => {
          count.current += 1;
          setDeleted(count.current);
        }}
      >
        Show undo notice
      </Button>
      <UndoSnackbar
        id={deleted === undefined ? undefined : String(deleted)}
        message={`Deleted session ${deleted}`}
        onUndo={() => setDeleted(undefined)}
        onClose={() => setDeleted(undefined)}
        horizontal={horizontal}
        action={action && { ...action, onClick: () => setDeleted(undefined) }}
      />
    </>
  );
}

const meta = {
  title: "Feedback/UndoSnackbar",
  component: UndoSnackbarExample,
} satisfies Meta<typeof UndoSnackbarExample>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** Clear of a side panel's buttons, as the Collections notices sit. */
export const Centered: Story = {
  args: { horizontal: "center" },
};

/** With another action before Undo, as when tracks were added to a session somewhere else. */
export const WithAction: Story = {
  args: { horizontal: "center", action: { label: "Open", onClick: () => {} } },
};
