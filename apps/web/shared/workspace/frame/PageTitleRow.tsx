import Box from "@mui/material/Box";
import Breadcrumbs from "@mui/material/Breadcrumbs";
import { alpha, type Theme } from "@mui/material/styles";
import Typography from "@mui/material/Typography";
import type { ReactNode } from "react";
import { titleRowSx } from "./layout";

type PageTitleRowProps = {
  /** The page label, which starts the breadcrumbs. */
  label: string;
  title?: ReactNode;
  /** Replaces the breadcrumbs. It renders the page's own `h1`. */
  heading?: ReactNode;
  /** Controls at the row's right end, such as the right panel's button. */
  actions?: ReactNode;
  /** Set when the row sits beside the side bar, under the left panel toggle. */
  clearLeftToggle: boolean;
  /** Set when the row reaches the window's right edge, under the right panel toggle. */
  clearRightToggle: boolean;
  /** Set while a panel toggle animates, so the padding slides with the panel. */
  animate: boolean;
};

/** The center panel's title row: breadcrumbs starting with the page label, or the page's own heading. */
export function PageTitleRow({
  label,
  title,
  heading,
  actions,
  clearLeftToggle,
  clearRightToggle,
  animate,
}: PageTitleRowProps) {
  return (
    <Box
      component="header"
      sx={titleRowSx({ clearLeft: clearLeftToggle, clearRight: clearRightToggle, animate })}
    >
      {heading ?? (
        <Breadcrumbs aria-label="Breadcrumb" sx={breadcrumbsSx}>
          <Typography
            variant="body2"
            component={title ? "span" : "h1"}
            display="block"
            sx={title ? parentCrumbSx : undefined}
          >
            {label}
          </Typography>
          {title && (
            <Typography variant="body2" component="h1" noWrap>
              {title}
            </Typography>
          )}
        </Breadcrumbs>
      )}
      {actions && (
        <Box sx={{ display: "flex", alignItems: "center", gap: 1, ml: "auto", pl: 1 }}>
          {actions}
        </Box>
      )}
    </Box>
  );
}

/**
 * The row is the top bar's navy, whose light text the current page's crumb takes. The page label
 * before it, and the separators, are dimmer so the current page stands out.
 */
const dimOnNavy = (theme: Theme) => alpha(theme.palette.primary.contrastText, 0.72);

const breadcrumbsSx = {
  minWidth: 0,
  typography: "body2",
  "& .MuiBreadcrumbs-separator": { color: dimOnNavy },
} as const;

/**
 * Three class selectors, so it outranks the top bar's two-class rule that MUI text inherits the
 * bar's light color, whatever order the styles load in.
 */
const parentCrumbSx = { "&&&": { color: dimOnNavy } } as const;
