import type { Meta, StoryObj } from "@storybook/react-vite";
import { useRef, useState } from "react";
import { NotificationProvider } from "./notifications";
import { Button } from "./Button";
import { UndoSnackbar } from "./UndoSnackbar";

function UndoSnackbarExample({ action }: { action?: { label: string; onClick: () => void } }) {
  const [deleted, setDeleted] = useState<number>();
  const count = useRef(0);
  return (
    <NotificationProvider>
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
        action={action && { ...action, onClick: () => setDeleted(undefined) }}
      />
    </NotificationProvider>
  );
}

const meta = {
  title: "Feedback/UndoSnackbar",
  component: UndoSnackbarExample,
} satisfies Meta<typeof UndoSnackbarExample>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** With another action before Undo, as when tracks were added to a session somewhere else. */
export const WithAction: Story = {
  args: { action: { label: "Open", onClick: () => {} } },
};
