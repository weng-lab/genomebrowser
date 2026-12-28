"use client";

import MenuOpenIcon from "@mui/icons-material/MenuOpen";
import type { RegisterableHotkey } from "@tanstack/react-hotkeys";
import { IconButton } from "../../ui/IconButton";
import { formatAriaKeyShortcuts, formatHotkeyDisplay, useHotkeyPlatform } from "../../ui/hotkeys";

type Side = "left" | "right";

type PanelToggleButtonProps = {
  side: Side;
  open: boolean;
  shortcut?: RegisterableHotkey;
  onToggle: () => void;
  tooltipPlacement: "right" | "bottom";
};

/** Shows or hides the side panel with id `${side}-panel`. */
export function PanelToggleButton({
  side,
  open,
  shortcut,
  onToggle,
  tooltipPlacement,
}: PanelToggleButtonProps) {
  const platform = useHotkeyPlatform();
  const label = `${open ? "Hide" : "Show"} ${side} panel`;
  const shortcutLabel =
    shortcut && platform ? formatHotkeyDisplay(shortcut, { platform }) : undefined;
  const ariaKeyShortcuts = shortcut ? formatAriaKeyShortcuts(shortcut, platform) : undefined;
  const pointsLeft = side === "left" ? open : !open;
  return (
    <IconButton
      label={label}
      tooltip={shortcutLabel ? `${label} (${shortcutLabel})` : label}
      tooltipPlacement={tooltipPlacement}
      // The button always sits over the top bar: the panel's title row, or the page's.
      tone="onPrimary"
      aria-expanded={open}
      aria-controls={`${side}-panel`}
      aria-keyshortcuts={ariaKeyShortcuts}
      onClick={onToggle}
    >
      <MenuOpenIcon sx={{ transform: pointsLeft ? "none" : "scaleX(-1)" }} />
    </IconButton>
  );
}
