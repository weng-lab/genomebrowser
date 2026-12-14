import { useId, type ReactNode } from "react";
import Button from "@mui/material/Button";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";

/**
 * A selected feature's details in a host's container, such as an app's side panel tab: a
 * heading naming the feature over its details. The host names the track.
 */
export function FeatureDetailsPane({ title, children }: { title: string; children: ReactNode }) {
  const heading = useId();
  return (
    <Stack component="section" aria-labelledby={heading} spacing={2} sx={{ minWidth: 0 }}>
      <Typography id={heading} variant="h6" component="h2" sx={{ overflowWrap: "anywhere" }}>
        {title}
      </Typography>
      {children}
    </Stack>
  );
}

/** A selected feature's details in the track's own window, for hosts that don't show them. */
export function FeatureDetailsDialog({
  title,
  maxWidth,
  onClose,
  children,
}: {
  title: string;
  maxWidth: "sm" | "md";
  onClose: () => void;
  children: ReactNode;
}) {
  const heading = useId();
  return (
    <Dialog open onClose={onClose} aria-labelledby={heading} fullWidth maxWidth={maxWidth}>
      <DialogTitle id={heading}>{title}</DialogTitle>
      <DialogContent dividers>{children}</DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Close</Button>
      </DialogActions>
    </Dialog>
  );
}
