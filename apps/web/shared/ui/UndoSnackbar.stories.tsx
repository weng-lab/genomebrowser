import type { Meta, StoryObj } from "@storybook/react-vite";
import { useRef, useState } from "react";
import { Button } from "./Button";
import { UndoSnackbar } from "./UndoSnackbar";

function UndoSnackbarExample() {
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
