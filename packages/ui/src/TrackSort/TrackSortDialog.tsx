import CloseIcon from "@mui/icons-material/Close";
import { Dialog, DialogActions, DialogContent, DialogTitle, IconButton } from "@mui/material";
import type { TrackStoreInstance } from "@weng-lab/genomebrowser";
import { useState } from "react";
import { TrackSortFormParts } from "./trackSortForm";
import type { TrackSortLevel } from "./trackSortForm";
import type { TrackSortOption } from "./trackSortOrder";

export type TrackSortDialogProps = {
  trackStore: TrackStoreInstance;
  open: boolean;
  onClose: () => void;
  /** The options people can add to the sort, listed in this order. */
  options: readonly TrackSortOption[];
  title?: string;
};

export function TrackSortDialog({
  trackStore,
  open,
  onClose,
  options,
  title = "Sort Tracks",
}: TrackSortDialogProps) {
  // The sort last applied to the track store, empty until the first Apply. Each opening
  // drafts from it, so Cancel discards an unfinished arrangement.
  const [applied, setApplied] = useState<readonly TrackSortLevel[]>([]);
  // MUI handles Escape before it reaches the drag sensors, so disable dialog
  // closing on Escape while a row is moving; Escape then cancels the move.
  const [moving, setMoving] = useState(false);

  return (
    <Dialog
      fullWidth
      maxWidth="sm"
      open={open}
      onClose={onClose}
      disableEscapeKeyDown={moving}
      slotProps={{
        paper: { sx: { borderRadius: 1.5, minHeight: 400 } },
        // A move interrupted by closing never reports its end.
        transition: { onExited: () => setMoving(false) },
      }}
    >
      <DialogTitle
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
        {title}
        <IconButton
          aria-label="Close track sorting"
          onClick={onClose}
          sx={{ color: "primary.contrastText" }}
        >
          <CloseIcon />
        </IconButton>
      </DialogTitle>
      {/* The dialog unmounts its content when closed, resetting the draft for the next opening. */}
      <TrackSortFormParts
        trackStore={trackStore}
        options={options}
        defaultSort={applied}
        onApplied={(sort) => {
          setApplied(sort);
          onClose();
        }}
        onCancel={onClose}
        onMovingChange={setMoving}
        // The buttons stay below the scrolling content, in the dialog's actions.
        layout={({ fields, actions }) => (
          <>
            {/* MUI drops the top padding under a title; keep the 12px gap the dialog has had. */}
            <DialogContent sx={{ p: { xs: 1.5, sm: 2 }, "&&": { pt: 1.5 } }}>
              {fields}
            </DialogContent>
            <DialogActions>{actions}</DialogActions>
          </>
        )}
      />
    </Dialog>
  );
}
