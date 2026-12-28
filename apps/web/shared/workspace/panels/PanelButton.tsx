import Box from "@mui/material/Box";
import Tooltip from "@mui/material/Tooltip";
import type { ReactNode, Ref } from "react";
import { Button } from "../../ui/Button";
import { onPrimaryOutline, visuallyHidden } from "../../ui/theme";
import { tokens } from "../../ui/tokens";
import { narrowTitleRow } from "../frame/layout";

type PanelButtonProps = {
  /** The main tab's title, which the button shows. */
  title: string;
  icon?: ReactNode;
  open: boolean;
  onToggle: () => void;
  /** Lets the page return focus here, such as when the panel hides with focus inside it. */
  ref?: Ref<HTMLButtonElement>;
};

/**
 * Shows the page's main right panel tab from the title row, opening it if it was closed, or
 * hides the right panel while that tab shows. It stays in place, highlighted while the tab shows.
 * It names no shortcut: Ctrl+Alt+B hides the whole panel whichever tab shows.
 *
 * It is a toggle button pressed while the main tab shows, not an expander: the panel can be open
 * on another tab, which the header's right panel toggle reports with `aria-expanded`. Its name
 * stays the tab's title, and the tooltip describes what a press does.
 *
 * It sits on the top bar's navy: a light outline, filled in the accent color while pressed.
 */
export function PanelButton({ title, icon, open, onToggle, ref }: PanelButtonProps) {
  return (
    <Tooltip title={`${open ? "Hide" : "Show"} ${title}`} placement="bottom" describeChild>
      <Button
        ref={ref}
        variant={open ? "primary" : "secondary"}
        size="small"
        startIcon={icon}
        aria-pressed={open}
        onClick={onToggle}
        sx={[buttonSx, open ? pressedSx : unpressedSx, icon !== undefined && iconOnlyWhenNarrowSx]}
      >
        {icon === undefined ? (
          title
        ) : (
          <Box component="span" sx={{ [narrowTitleRow]: visuallyHidden }}>
            {title}
          </Box>
        )}
      </Button>
    </Tooltip>
  );
}

const buttonSx = {
  flexShrink: 0,
  height: 34,
  px: 1.75,
  borderRadius: tokens.radius.control,
  typography: "body1",
  "& .MuiButton-startIcon": { mr: 1 },
} as const;

const unpressedSx = {
  color: "primary.contrastText",
  borderColor: onPrimaryOutline,
  "&:hover": { borderColor: "primary.contrastText" },
} as const;

/**
 * Filled in the accent color. Hover and focus lighten it rather than taking the navy surface's
 * light tint, whose rule has four parts (two classes, the `:not()` attribute, the state); five
 * here outrank it.
 */
const pressedSx = {
  bgcolor: "secondary.main",
  color: "secondary.contrastText",
  "&&&[aria-pressed='true']:hover, &&&[aria-pressed='true'].Mui-focusVisible": {
    bgcolor: "secondary.light",
  },
} as const;

/** In a narrow title row, only the icon shows; the title stays the button's name. */
const iconOnlyWhenNarrowSx = {
  [narrowTitleRow]: { minWidth: 0, px: 0.75, "& .MuiButton-startIcon": { mx: 0 } },
} as const;
