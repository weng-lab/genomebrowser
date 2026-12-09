import MenuOpenIcon from "@mui/icons-material/MenuOpen";
import { IconButton } from "../../ui/IconButton";

type Side = "left" | "right";

type PanelToggleButtonProps = {
  side: Side;
  open: boolean;
  onToggle: () => void;
  tooltipPlacement: "right" | "bottom";
};

/** Shows or hides the side panel with id `${side}-panel`. */
export function PanelToggleButton({
  side,
  open,
  onToggle,
  tooltipPlacement,
}: PanelToggleButtonProps) {
  const label = `${open ? "Hide" : "Show"} ${side} panel`;
  const shortcut = side === "left" ? "Ctrl+B" : "Ctrl+Alt+B";
  const pointsLeft = side === "left" ? open : !open;
  return (
    <IconButton
      label={label}
      tooltip={`${label} (${shortcut})`}
      tooltipPlacement={tooltipPlacement}
      // While the panel is open, the button sits over the panel's navy title row.
      tone={open ? "onPrimary" : "default"}
      aria-expanded={open}
      aria-controls={`${side}-panel`}
      aria-keyshortcuts={side === "left" ? "Control+b" : "Control+Alt+b"}
      onClick={onToggle}
    >
      <MenuOpenIcon sx={{ transform: pointsLeft ? "none" : "scaleX(-1)" }} />
    </IconButton>
  );
}
