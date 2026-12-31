import type { Meta, StoryObj } from "@storybook/react-vite";
import { Button } from "./Button";
import { NotificationProvider, useNotifications } from "./notifications";

function Example() {
  const notify = useNotifications();
  return (
    <>
      <Button onClick={() => notify.info("Added 2 tracks")}>Show information</Button>
      <Button
        onClick={() =>
          notify.error("Couldn’t add the tracks.", {
            details: "The file server didn’t respond. Check the track URLs and try again.",
          })
        }
      >
        Show error with details
      </Button>
    </>
  );
}

const meta = {
  title: "Feedback/Notifications",
  component: Example,
  decorators: [
    (Story) => (
      <NotificationProvider>
        <Story />
      </NotificationProvider>
    ),
  ],
} satisfies Meta<typeof Example>;

export default meta;
export const Default: StoryObj<typeof meta> = {};
