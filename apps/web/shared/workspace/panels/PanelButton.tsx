import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Tooltip from "@mui/material/Tooltip";
import type { ReactNode, Ref } from "react";
import { visuallyHidden } from "../../ui/theme";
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
 */
export function PanelButton({ title, icon, open, onToggle, ref }: PanelButtonProps) {
  return (
    <Tooltip title={`${open ? "Hide" : "Show"} ${title}`} placement="bottom">
      <Button
        ref={ref}
        variant="outlined"
        size="small"
        startIcon={icon}
        aria-expanded={open}
        aria-controls="right-panel"
        onClick={onToggle}
        sx={[buttonSx, icon !== undefined && iconOnlyWhenNarrowSx, open && openSx]}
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
  borderRadius: 1.5,
  textTransform: "none",
  typography: "body1",
  "& .MuiButton-startIcon": { mr: 1 },
} as const;

/** In a narrow title row, only the icon shows; the title stays the button's name. */
const iconOnlyWhenNarrowSx = {
  [narrowTitleRow]: { minWidth: 0, px: 0.75, "& .MuiButton-startIcon": { mx: 0 } },
} as const;

/** Filled with the primary color while its tab shows, like the panel's title row. */
const openSx = {
  color: "primary.contrastText",
  borderColor: "primary.main",
  bgcolor: "primary.main",
  "&:hover": { bgcolor: "primary.dark", borderColor: "primary.dark" },
} as const;
