import type { Meta, StoryObj } from "@storybook/react-vite";
import { useRef, useState } from "react";
import { NotificationStack } from "./NotificationStack";
import { Button } from "./Button";
import { StatusSnackbar, type StatusSeverity } from "./StatusSnackbar";

function StatusSnackbarExample({ severity = "info" }: { severity?: StatusSeverity }) {
  const [shown, setShown] = useState<number>();
  const count = useRef(0);
  return (
    <NotificationStack>
      <Button
        variant="secondary"
        onClick={() => {
          count.current += 1;
          setShown(count.current);
        }}
      >
        Show notice
      </Button>
      <StatusSnackbar
        id={shown === undefined ? undefined : String(shown)}
        message={
          severity === "error"
            ? "Couldn’t add the tracks. Check your connection and try again."
            : `Added ${shown} tracks`
        }
        severity={severity}
        onClose={() => setShown(undefined)}
      />
    </NotificationStack>
  );
}

const meta = {
  title: "Feedback/StatusSnackbar",
  component: StatusSnackbarExample,
} satisfies Meta<typeof StatusSnackbarExample>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Failure: Story = {
  args: { severity: "error" },
};
