import type { Theme } from "@mui/material/styles";
import { titleBarSurfaceSx } from "../../ui/theme";
import { tokens } from "../../ui/tokens";

/** Height of the floating header and of every column's title row beneath it. */
export const TITLE_ROW_HEIGHT = 48;

/** Padding that keeps a title row's content clear of one of the header's panel toggles. */
export const TOGGLE_CLEARANCE = 6.5;

/**
 * Styles for a title row too narrow for its controls' labels, such as on a phone or
 * beside an open panel. Controls drop their labels so the page's heading stays usable.
 */
export const narrowTitleRow = "@container title-row (max-width: 480px)";

/**
 * The top row of each column. The rows line up, in the top bar's navy, so they read as one
 * bar across the window with one bottom border.
 * Set `clearLeft` or `clearRight` while the header's toggle on that side sits over the row.
 * Set `animate` while a panel toggle animates, so content slides clear of the header's
 * toggle with the panel; otherwise the padding changes instantly, as on page changes.
 */
export function titleRowSx({ clearLeft = false, clearRight = false, animate = false } = {}) {
  return {
    ...titleBarSurfaceSx,
    display: "flex",
    alignItems: "center",
    flexShrink: 0,
    containerType: "inline-size",
    containerName: "title-row",
    // The content area matches the header's height, with the border drawn below it, so
    // title text and the header's toggles share the same vertical center.
    boxSizing: "content-box",
    height: TITLE_ROW_HEIGHT,
    pl: clearLeft ? TOGGLE_CLEARANCE : 1.5,
    pr: clearRight ? TOGGLE_CLEARANCE : 1.5,
    borderBottom: 1,
    borderColor: tokens.color.titleBarBorder,
    // Give every title the same line box, including in browsers without text-box support.
    "& .MuiTypography-root, & .MuiBreadcrumbs-li, & .MuiBreadcrumbs-separator": {
      textBox: "normal",
      lineHeight: "20px",
      paddingBlock: 0,
    },
    transition: (theme: Theme) =>
      animate
        ? theme.transitions.create("padding", {
            duration: theme.transitions.duration.shorter,
            easing: theme.transitions.easing.easeInOut,
          })
        : "none",
    "@media (prefers-reduced-motion: reduce)": { transition: "none" },
  } as const;
}
