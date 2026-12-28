import { grey } from "@mui/material/colors";
import { alpha, createTheme, type Theme } from "@mui/material/styles";
import type {} from "@mui/x-data-grid-premium/themeAugmentation";
import { tokens } from "./tokens";

declare module "@mui/material/styles" {
  interface TypeBackground {
    // A blue-tinted surface for areas set apart from the page and paper backgrounds.
    subtle: string;
    // A light navy tint for a card set into a panel, such as the current session card.
    muted: string;
  }
}

const textPrimary = tokens.color.text.primary;

/**
 * Trims a text box to its cap height and baseline. A font's space above and below its
 * letters is uneven, so untrimmed text sits slightly high in whatever centers it.
 * `text-box` applies to block containers and inline boxes and is not inherited, so set it
 * on the element that directly contains the text, not on a flex container around it.
 */
export const textBoxTrim = { textBox: "trim-both cap alphabetic" } as const;

/** Hides text from view while screen readers still read it. */
export const visuallyHidden = {
  position: "absolute",
  width: "1px",
  height: "1px",
  margin: "-1px",
  padding: 0,
  border: 0,
  overflow: "hidden",
  clip: "rect(0 0 0 0)",
  whiteSpace: "nowrap",
} as const;

/** The hover and keyboard-focus tint for a control on a navy surface. */
export const onPrimaryStateSx = {
  bgcolor: (theme: Theme) => alpha(theme.palette.primary.contrastText, 0.12),
} as const;

/**
 * An icon button over a navy area it is not inside, such as the left panel's toggle in the
 * floating header: a light icon with the navy surface's hover and focus tint.
 */
export const onPrimaryIconButtonSx = {
  color: "primary.contrastText",
  "&:hover, &.Mui-focusVisible": onPrimaryStateSx,
} as const;

/**
 * A navy surface, such as the side bar. MUI text, icon buttons, and inputs set their own colors, so inside the surface they inherit its light
 * text color instead. Menus and dialogs opened from it render outside it and stay light.
 */
export const primarySurfaceSx = {
  bgcolor: "primary.main",
  color: "primary.contrastText",
  "& .MuiTypography-root, & .MuiIconButton-root, & .MuiInputBase-root": { color: "inherit" },
  "& .MuiDivider-root": {
    borderColor: (theme: Theme) => alpha(theme.palette.primary.contrastText, 0.24),
  },
  // Current links, such as the side bar's current page, keep their own stronger tint.
  "& .MuiButtonBase-root:not([aria-current]):hover, & .MuiButtonBase-root:not([aria-current]).Mui-focusVisible":
    onPrimaryStateSx,
} as const;

/**
 * The workspace's top bar: every column's title row, in a lighter navy than the side bar, so
 * the rows read as one bar across the window. Controls inside it take the navy surface's
 * light text and hover tint.
 */
export const titleBarSurfaceSx = {
  ...primarySurfaceSx,
  bgcolor: tokens.color.titleBar,
  "& .MuiDivider-root": { borderColor: tokens.color.titleBarBorder },
} as const;

/** A light outline for a control on a navy surface, such as a field or an outlined button. */
export const onPrimaryOutline = (theme: Theme) => alpha(theme.palette.primary.contrastText, 0.32);

/** A faint light fill for a control on a navy surface, such as a field or a status tag. */
export const onPrimaryFill = (theme: Theme) => alpha(theme.palette.primary.contrastText, 0.08);

/** The corner radius of control cards and the buttons inside them, so the two match. */
const controlRadius = (theme: Theme) => Number(theme.shape.borderRadius) * tokens.radius.control;

// Shared theme for the web application and workspace.
export const theme = createTheme({
  palette: {
    primary: tokens.color.brand,
    secondary: tokens.color.accent,
    text: tokens.color.text,
    background: tokens.color.surface,
    divider: tokens.color.border.divider,
    action: {
      // Icons use this color. MUI's default is 54% black; icons should be fully opaque.
      active: grey[800],
      // Neutral state layers are tinted with the text color rather than MUI's default black.
      hover: alpha(textPrimary, 0.04),
      selected: alpha(textPrimary, 0.08),
      focus: alpha(textPrimary, 0.12),
    },
  },
  components: {
    // The browser toolbar centers sections that wrap onto a new line.
    GbControlToolbar: { styleOverrides: { root: { justifyContent: "center" } } },
    // Control groups, such as the browser toolbar sections, are paper cards.
    GbLabeledGroup: {
      styleOverrides: {
        root: ({ theme }) => ({
          backgroundColor: theme.palette.background.paper,
          borderRadius: controlRadius(theme),
        }),
      },
    },
    // Toggle groups, such as the browser's interaction modes, are separate borderless buttons.
    // The selected one sits on a rounded tint.
    MuiToggleButtonGroup: {
      styleOverrides: {
        root: { gap: 4 },
        // Theme overrides follow MUI's rules that join grouped buttons, so this one wins.
        grouped: ({ theme }) => ({ border: 0, margin: 0, borderRadius: controlRadius(theme) }),
      },
    },
    // Workspace text goes through Typography, so trimming here covers titles, labels, and body text.
    MuiTypography: {
      styleOverrides: {
        root: textBoxTrim,
        // noWrap clips overflow, and a trimmed box ends at the cap height and baseline, which
        // would cut off ascenders, descenders, and round letters. Symmetric padding gives them
        // room inside the clip without moving the text off center.
        noWrap: { paddingBlock: "0.3em" },
      },
    },
    MuiBreadcrumbs: {
      styleOverrides: {
        // Trim the list items, which contain the inline labels. The separator is a flex
        // container by default, which text-box ignores, so make it a block.
        li: textBoxTrim,
        separator: { ...textBoxTrim, display: "block" },
      },
    },
    MuiListItemText: {
      styleOverrides: {
        // Trimmed lines have no line-height padding between them, so the primary text's
        // descenders would touch the secondary text below. Restore a gap between the two.
        secondary: { marginTop: 6 },
      },
    },
    // Suggestions stack lines of text, such as a gene's name over its description. Trimmed, they
    // would touch or overlap, so restore the same gap between them.
    MuiAutocomplete: {
      styleOverrides: {
        option: { "& .MuiTypography-root + .MuiTypography-root": { marginTop: 6 } },
      },
    },
    // Snackbars, such as Undo after a deletion, are near-black with a light blue action, which
    // stays readable on them where the navy primary would not.
    MuiSnackbarContent: {
      styleOverrides: {
        root: ({ theme }) => ({
          backgroundColor: theme.palette.text.primary,
          color: theme.palette.primary.contrastText,
          borderRadius: controlRadius(theme),
        }),
        action: ({ theme }) => ({ "& .MuiButton-root": { color: theme.palette.secondary.main } }),
      },
    },
    // Data grids sit on the page, so their rows and header take the page's white rather than the
    // paper color, and column dividers use the divider color, which the grid would otherwise
    // lighten almost to white.
    MuiDataGrid: {
      styleOverrides: {
        root: ({ theme }) => ({
          // Doubled to outweigh the grid's own variables, which it sets with one class.
          "&&": {
            "--DataGrid-t-color-background-base": theme.palette.background.default,
            "--DataGrid-t-header-background-base": theme.palette.background.default,
          },
          // Dividers go between columns, not at the grid's right edge.
          "& .MuiDataGrid-columnHeader--last .MuiDataGrid-columnSeparator": { display: "none" },
        }),
        columnSeparator: ({ theme }) => ({ color: theme.palette.divider }),
      },
    },
    MuiTooltip: {
      defaultProps: { enterDelay: 500 },
      styleOverrides: {
        // Trimming removes the text's line-height padding, so restore the tooltip's height here.
        tooltip: { ...textBoxTrim, paddingTop: 8, paddingBottom: 8 },
      },
    },
  },
});
