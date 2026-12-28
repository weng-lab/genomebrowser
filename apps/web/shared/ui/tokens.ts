/**
 * Design primitives and semantic tokens for `@weng-lab/web`.
 *
 * Take colors, radii, and shared layout spacing from here (or `theme.ts`) instead of inventing
 * one-off hex colors, pixel radii, or padding values in components. Semantic status colors
 * (success, warning, error) are reserved for meaning, never decoration.
 */

const palettePrimitives = {
  navy900: "#0F133E",
  navy800: "#171C55",
  navy700: "#2C3570",
  navy600: "#49539A",
  navy500: "#5260A4",
  sky500: "#5C88D5",
  sky400: "#7FA6E8",
  sky300: "#9DBFF8",
  ink900: "#151822",
  ink600: "#666970",
  ink400: "#9C9EA6",
  ink200: "#CED1D9",
  white: "#FFFFFF",
  surfacePaper: "#FBFBFE",
  surfaceSubtle: "#F2F5FF",
  surfaceMuted: "#E9EAF1",
} as const;

export const tokens = {
  color: {
    brand: {
      main: palettePrimitives.navy800,
      dark: palettePrimitives.navy900,
      light: palettePrimitives.navy500,
      contrastText: palettePrimitives.white,
    },
    accent: {
      main: palettePrimitives.sky400,
      dark: palettePrimitives.sky500,
      light: palettePrimitives.sky300,
      contrastText: palettePrimitives.navy900,
    },
    text: {
      primary: palettePrimitives.ink900,
      secondary: palettePrimitives.ink600,
      disabled: palettePrimitives.ink400,
    },
    surface: {
      default: palettePrimitives.white,
      paper: palettePrimitives.surfacePaper,
      subtle: palettePrimitives.surfaceSubtle,
      muted: palettePrimitives.surfaceMuted,
    },
    border: {
      divider: palettePrimitives.ink200,
    },
    /** The workspace's top bar, which every column's title row is part of. */
    titleBar: palettePrimitives.navy700,
    /** The top bar's borders: its bottom edge and the lines between its columns. */
    titleBarBorder: palettePrimitives.navy600,
  },
  /** Corner radii in MUI's 4px spacing units, derived from one scale across the app. */
  radius: {
    /** Toolbar cards, toggle buttons, snackbars, compact rows (6px). */
    control: 1.5,
    /** Buttons, inputs, form cards, alerts, outlined boxes (8px). */
    button: 2,
    /** Menus, popovers, dialogs (12px). */
    overlay: 3,
    /** Full pill chips and group badges. */
    pill: 999,
  },
  /** Shared spacing constants (in MUI's 8px spacing units) so sibling parts stay aligned. */
  space: {
    /** Horizontal inset aligning section labels, list rows, and status messages. */
    listInsetX: 1.5,
  },
} as const;

/**
 * Fields stacked below a dialog's title, with room above the first one's floating label.
 * MUI removes the content's top padding after a title, so this restores it.
 */
export const dialogFieldsSx = {
  display: "flex",
  flexDirection: "column",
  gap: 2,
  "&&": { pt: 1 },
} as const;

/** A dialog's action row, lined up with its title and content. */
export const dialogActionsSx = {
  px: 3,
  pb: 2.5,
  gap: 1,
  flexWrap: "wrap",
} as const;

/** The bordered column shared by `FormCard` and nested field groups. */
export const formCardSx = {
  display: "flex",
  flexDirection: "column",
  alignItems: "stretch",
  gap: 1.5,
  p: 1.5,
  borderRadius: tokens.radius.button,
} as const;

/**
 * The look every app button shares, for a theme that restyles buttons it does not render
 * through `Button`, such as a package's inside an app pane.
 */
export const baseButtonSx = {
  px: 1.5,
  borderRadius: tokens.radius.button,
  textTransform: "none",
  typography: "body2",
  fontWeight: "fontWeightMedium",
  whiteSpace: "nowrap",
} as const;
