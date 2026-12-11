import Add from "@mui/icons-material/Add";
import DeleteOutline from "@mui/icons-material/DeleteOutline";
import Download from "@mui/icons-material/Download";
import Stack from "@mui/material/Stack";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";
import { Button } from "./Button";
import type { ButtonVariant } from "./Button";

// One spy for every button in the stories, so the Actions panel logs their clicks.
const onClick = fn();

const meta = {
  title: "Primitives/Button",
  component: Button,
  args: {
    children: "Save changes",
    variant: "primary",
    size: "medium",
    onClick,
  },
} satisfies Meta<typeof Button>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Primary: Story = {};

const variants: { variant: ButtonVariant; label: string }[] = [
  { variant: "primary", label: "Primary" },
  { variant: "secondary", label: "Secondary" },
  { variant: "ghost", label: "Ghost" },
  { variant: "neutral", label: "Cancel (neutral)" },
  { variant: "danger", label: "Delete (danger)" },
  { variant: "danger-outline", label: "Remove (danger-outline)" },
  { variant: "danger-ghost", label: "Discard (danger-ghost)" },
];

/** Every semantic variant side by side at medium and small sizes. */
export const AllVariants: Story = {
  render: () => (
    <Stack spacing={2}>
      <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
        {variants.map(({ variant, label }) => (
          <Button key={variant} variant={variant} onClick={onClick}>
            {label}
          </Button>
        ))}
      </Stack>
      <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
        {variants.map(({ variant, label }) => (
          <Button key={variant} variant={variant} size="small" onClick={onClick}>
            {label}
          </Button>
        ))}
      </Stack>
    </Stack>
  ),
};

export const WithIcons: Story = {
  render: () => (
    <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
      <Button variant="primary" startIcon={<Add />} onClick={onClick}>
        Add tracks
      </Button>
      <Button variant="secondary" startIcon={<Download />} onClick={onClick}>
        Download SVG
      </Button>
      <Button variant="danger-outline" startIcon={<DeleteOutline />} onClick={onClick}>
        Delete all
      </Button>
    </Stack>
  ),
};

export const States: Story = {
  render: () => (
    <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
      <Button variant="primary" loading onClick={onClick}>
        Saving…
      </Button>
      <Button variant="primary" disabled onClick={onClick}>
        Disabled primary
      </Button>
      <Button variant="secondary" disabled onClick={onClick}>
        Disabled secondary
      </Button>
    </Stack>
  ),
};
