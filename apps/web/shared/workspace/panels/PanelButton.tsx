import Box from "@mui/material/Box";
import Tooltip from "@mui/material/Tooltip";
import type { ReactNode } from "react";
import { Button } from "../../ui/Button";
import { visuallyHidden } from "../../ui/theme";
import { tokens } from "../../ui/tokens";
import { narrowTitleRow } from "../frame/layout";

type PanelButtonProps = {
  /** The panel's title, which the button shows. */
  title: string;
  icon?: ReactNode;
  open: boolean;
  onToggle: () => void;
};

/**
 * Shows or hides the right panel from the page's title row. It stays in place while the
 * panel is open, highlighted, and the panel's own close button hides it too.
 */
export function PanelButton({ title, icon, open, onToggle }: PanelButtonProps) {
  return (
    <Tooltip title={`${open ? "Hide" : "Show"} ${title} panel (Ctrl+Alt+B)`} placement="bottom">
      <Button
        variant={open ? "primary" : "secondary"}
        size="small"
        startIcon={icon}
        aria-expanded={open}
        aria-controls="right-panel"
        aria-keyshortcuts="Control+Alt+b"
        onClick={onToggle}
        sx={[buttonSx, icon !== undefined && iconOnlyWhenNarrowSx]}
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

/** In a narrow title row, only the icon shows; the title stays the button's name. */
const iconOnlyWhenNarrowSx = {
  [narrowTitleRow]: { minWidth: 0, px: 0.75, "& .MuiButton-startIcon": { mx: 0 } },
} as const;
