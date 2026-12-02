import type { ReactNode } from "react";
import IconButton from "@mui/material/IconButton";
import Popover from "@mui/material/Popover";
import Stack from "@mui/material/Stack";
import Tooltip from "@mui/material/Tooltip";

export type ControlAction = {
  label: string;
  icon: ReactNode;
  disabled?: boolean;
  run: () => void;
};

/** Shared presentation for track and track-set commands; their stores own mutations. */
export function ControlActions({
  label,
  actions,
  size = 24,
}: {
  label: string;
  actions: readonly ControlAction[];
  size?: number;
}) {
  return (
    <Stack
      role="toolbar"
      aria-label={label}
      alignItems="center"
      onPointerDown={(event) => event.stopPropagation()}
    >
      {actions.map((action) => (
        <Tooltip
          key={action.label}
          title={action.label}
          describeChild
          disableInteractive
          placement="right"
        >
          <span>
            <IconButton
              size="small"
              aria-label={action.label}
              disabled={action.disabled}
              onClick={action.run}
              sx={{ width: size, height: size, p: 0.25 }}
            >
              {action.icon}
            </IconButton>
          </span>
        </Tooltip>
      ))}
    </Stack>
  );
}

export function ControlActionsPopover({
  label,
  anchor,
  onClose,
  actions,
}: {
  label: string;
  anchor: SVGElement | null;
  onClose: () => void;
  actions: readonly ControlAction[];
}) {
  return (
    <Popover
      open={Boolean(anchor)}
      anchorEl={anchor}
      onClose={onClose}
      disableScrollLock
      anchorOrigin={{ vertical: "center", horizontal: "right" }}
      transformOrigin={{ vertical: "center", horizontal: "left" }}
      slotProps={{
        paper: { role: "dialog", "aria-label": label, sx: { ml: 0.5, p: 0.5, borderRadius: 1 } },
      }}
    >
      <ControlActions label={label} actions={actions} />
    </Popover>
  );
}
