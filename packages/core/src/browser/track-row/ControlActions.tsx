import type { ReactNode } from "react";
import IconButton, { type IconButtonProps } from "@mui/material/IconButton";
import Popover from "@mui/material/Popover";
import Stack from "@mui/material/Stack";
import { ControlTooltip } from "./ControlTooltip";

export type ControlAction = {
  label: string;
  icon: ReactNode;
  disabled?: boolean;
  run: () => void;
};

/**
 * An icon button that can draw inside an SVG `foreignObject`. WebKit paints HTML there without
 * the SVG transforms above it once the HTML gets its own layer, so in Safari a button with
 * MUI's `position: relative` or its absolutely placed ripple draws at the top of the SVG or not
 * at all. This one stays static, has no ripple, and shows keyboard focus with an outline. Keep
 * other HTML in a `foreignObject` free of positioning, transforms, and opacity for the same reason.
 */
export function ControlButton({ sx, ...props }: IconButtonProps) {
  return (
    <IconButton
      {...props}
      disableRipple
      sx={[
        {
          position: "static",
          "&.Mui-focusVisible": {
            outline: "2px solid",
            outlineColor: "primary.main",
            outlineOffset: -2,
          },
        },
        ...(Array.isArray(sx) ? sx : [sx]),
      ]}
    />
  );
}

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
    <Stack role="toolbar" aria-label={label} alignItems="center">
      {actions.map((action) => (
        <ControlTooltip key={action.label} title={action.label} placement="right">
          <span>
            <ControlButton
              size="small"
              aria-label={action.label}
              disabled={action.disabled}
              onClick={action.run}
              sx={{ width: size, height: size, p: 0.25 }}
            >
              {action.icon}
            </ControlButton>
          </span>
        </ControlTooltip>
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
        paper: {
          role: "dialog",
          "aria-label": label,
          onPointerDown: (event) => event.stopPropagation(),
          sx: { ml: 0.5, p: 0.5, borderRadius: 1 },
        },
      }}
    >
      <ControlActions label={label} actions={actions} />
    </Popover>
  );
}
