import Box from "@mui/material/Box";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { Button } from "./Button";
import { ModalDialog } from "./ModalDialog";

function ModalDialogShowcase() {
  const [open, setOpen] = useState<"default" | "primary">();
  return (
    <Stack direction="row" spacing={1}>
      <Button variant="secondary" onClick={() => setOpen("default")}>
        Open standard dialog
      </Button>
      <Button variant="secondary" onClick={() => setOpen("primary")}>
        Open preview header dialog
      </Button>
      <ModalDialog
        open={open === "default"}
        onClose={() => setOpen(undefined)}
        title="Add tracks"
        maxWidth="sm"
        stackedContent
        actions={
          <>
            <Button variant="neutral" onClick={() => setOpen(undefined)}>
              Cancel
            </Button>
            <Button variant="primary" onClick={() => setOpen(undefined)}>
              Review
            </Button>
          </>
        }
      >
        <Typography variant="body2" color="text.secondary">
          Paste hosted BigWig, BigBed, or BAM URLs to inspect and add them.
        </Typography>
      </ModalDialog>
      <ModalDialog
        open={open === "primary"}
        onClose={() => setOpen(undefined)}
        title="Exported image"
        headerTone="primary"
        closeLabel="Close image preview"
        maxWidth="sm"
        actions={
          <>
            <Button variant="neutral" onClick={() => setOpen(undefined)}>
              Close
            </Button>
            <Button variant="primary" onClick={() => setOpen(undefined)}>
              Download SVG
            </Button>
          </>
        }
      >
        <Box
          sx={{
            height: 160,
            mt: 2,
            border: 1,
            borderColor: "divider",
            borderRadius: 1,
            display: "grid",
            placeItems: "center",
          }}
        >
          <Typography variant="body2" color="text.secondary">
            Rendered genome browser preview
          </Typography>
        </Box>
      </ModalDialog>
    </Stack>
  );
}

const meta = {
  title: "Overlays/ModalDialog",
  component: ModalDialogShowcase,
} satisfies Meta<typeof ModalDialogShowcase>;

export default meta;

export const Variants: StoryObj<typeof meta> = {};
