import { useState, type RefObject } from "react";
import Dialog from "@mui/material/Dialog";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import IconButton from "@mui/material/IconButton";
import CloseIcon from "@mui/icons-material/Close";
import type { BrowserStoreInstance } from "@weng-lab/genomebrowser";
import { DownloadImageForm, type DownloadImageChoices } from "./downloadImageForm";

export type DownloadImageDialogProps = {
  browserStore: BrowserStoreInstance;
  /** The same ref passed to the GenomeBrowser's `svgRef`. */
  svgRef: RefObject<SVGSVGElement | null>;
  open: boolean;
  onClose: () => void;
};

/** Choose a format and resolution, then download every track of the browser as one image. */
export function DownloadImageDialog({
  browserStore,
  svgRef,
  open,
  onClose,
}: DownloadImageDialogProps) {
  // Choices outlive the form, which unmounts after the dialog closes, so reopening keeps them.
  const [choices, setChoices] = useState<DownloadImageChoices>();

  return (
    <Dialog
      fullWidth
      maxWidth="xs"
      open={open}
      onClose={onClose}
      aria-labelledby="genomebrowser-download-image-title"
      slotProps={{ paper: { sx: { borderRadius: 1.5 } } }}
    >
      <DialogTitle
        id="genomebrowser-download-image-title"
        sx={{
          alignItems: "center",
          bgcolor: "primary.dark",
          color: "primary.contrastText",
          display: "flex",
          fontWeight: 700,
          justifyContent: "space-between",
          py: 1.25,
          pr: 1,
        }}
      >
        Download image
        <IconButton
          aria-label="Close download image"
          onClick={onClose}
          sx={{ color: "primary.contrastText" }}
        >
          <CloseIcon />
        </IconButton>
      </DialogTitle>
      {/* MUI drops the top padding under a title; keep the 8px gap the dialog has always had. */}
      <DialogContent sx={{ p: { xs: 1.5, sm: 2 }, "&&": { pt: 1 } }}>
        <DownloadImageForm
          browserStore={browserStore}
          svgRef={svgRef}
          defaultChoices={choices}
          onChoicesChange={setChoices}
          onDownloaded={onClose}
          onCancel={onClose}
          closing={!open}
        />
      </DialogContent>
    </Dialog>
  );
}
