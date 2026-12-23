"use client";

import Box from "@mui/material/Box";
import FormHelperText from "@mui/material/FormHelperText";
import Typography from "@mui/material/Typography";
import { createTheme, ThemeProvider, type ThemeOptions } from "@mui/material/styles";
import type { TrackMutationResult } from "@weng-lab/genomebrowser";
import {
  TrackSettingsColorFieldProvider,
  type TrackSettingsColorFieldProps,
} from "@weng-lab/genomebrowser-tracks/shared";
import { useState, type ReactNode } from "react";
import { swatchColors } from "../../../shared/ui/color";
import { InlineAlert } from "../../../shared/ui/InlineAlert";
import { SectionHeader, type SectionAction } from "../../../shared/ui/SectionHeader";
import { SwatchPicker } from "../../../shared/ui/SwatchPicker";
import { theme } from "../../../shared/ui/theme";
import { baseButtonSx, tokens } from "../../../shared/ui/tokens";

/** A header action that changes the track or track set, and says why when it cannot. */
export type SettingsPaneAction = Omit<SectionAction, "onClick"> & {
  onClick: () => TrackMutationResult;
};

/**
 * The settings pane's look for the browser's settings shown elsewhere, such as in a table of
 * tracks: sections as headings over their fields, the app's buttons and fields, and colors chosen
 * from the app's swatches.
 */
export function SettingsPaneTheme({ children }: { children: ReactNode }) {
  return (
    <ThemeProvider theme={paneTheme}>
      <TrackSettingsColorFieldProvider component={TrackColorField}>
        {children}
      </TrackSettingsColorFieldProvider>
    </ThemeProvider>
  );
}

/**
 * A settings tab's content in the app's look: a heading naming what it configures, with its
 * actions, over the browser's settings, set apart by space, with colors chosen from the app's
 * swatches. Its theme reaches only the pane, so the browser's settings windows and other track
 * forms in the app keep their look. When an action does nothing, the pane says why under the
 * heading.
 */
export function SettingsPane({
  title,
  actions,
  children,
}: {
  title: string;
  actions: readonly SettingsPaneAction[];
  children: ReactNode;
}) {
  // Why the last header action did nothing, such as while the browser blocks changes.
  const [error, setError] = useState<string>();
  const headerActions = actions.map(
    ({ onClick, ...action }): SectionAction => ({
      ...action,
      onClick: () => {
        const result = onClick();
        setError(result.ok ? undefined : result.error);
      },
    }),
  );
  return (
    <SettingsPaneTheme>
      {/* One column that may shrink below its content, such as a long title, to the panel. */}
      <Box sx={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 1 }}>
        <SectionHeader title={title} component="h2" actions={headerActions} />
        {error ? <InlineAlert severity="error">{error}</InlineAlert> : null}
        {children}
      </Box>
    </SettingsPaneTheme>
  );
}

/** A track color as the app's swatches, with any other color from the + picker. */
function TrackColorField({ label, value, disabled, onCommit }: TrackSettingsColorFieldProps) {
  // Why the last choice was refused. It is forgotten once the color changes another way, so it
  // never comes back if the color returns to the one it was refused for.
  const [failure, setFailure] = useState<{ value: string; error: string }>();
  if (failure && failure.value !== value) setFailure(undefined);
  const error = failure && !disabled ? failure.error : undefined;
  return (
    // A line of its own in a field grid, whose columns are narrower than a row of swatches.
    <Box sx={{ display: "grid", gap: 1, minWidth: 0, gridColumn: "1 / -1" }}>
      {/* The swatches' group is named by the label already. */}
      <Typography variant="caption" color="text.secondary" aria-hidden>
        {label}
      </Typography>
      <SwatchPicker
        label={label}
        customLabel={`Custom ${lowerFirstWord(label)}`}
        colors={swatchColors}
        value={value}
        allowCustom
        align="start"
        disabled={disabled}
        onChange={(color) => {
          // The row offers no "none" option, so it always gives a color.
          if (color === null || color.toLowerCase() === value.toLowerCase()) return;
          const result = onCommit(color);
          setFailure(result.ok ? undefined : { value, error: result.error });
        }}
      />
      {error ? (
        <FormHelperText role="alert" error sx={{ m: 0 }}>
          {error}
        </FormHelperText>
      ) : null}
    </Box>
  );
}

/**
 * The app theme for a settings pane: each settings section as a heading over its fields, set
 * apart by space rather than a box; the packages' buttons and fields in the app's shapes, as
 * the app's own `Button` and `TextField` draw them; and a track set's child rows as flat
 * outlined boxes rather than raised panels.
 */
const paneTheme = createTheme(theme, {
  components: {
    GbTrackSettingsSection: {
      styleOverrides: {
        root: ({ theme }) => ({
          border: 0,
          borderRadius: 0,
          gap: theme.spacing(1.5),
          marginTop: theme.spacing(2),
          padding: 0,
          // A fieldset's top padding falls between its legend and its fields. An outlined
          // field's label rises above the field, so this leaves room for it.
          paddingTop: theme.spacing(2),
        }),
        title: ({ theme }) => ({
          ...theme.typography.subtitle2,
          color: theme.palette.text.primary,
          padding: 0,
        }),
      },
    },
    MuiButton: {
      defaultProps: { disableElevation: true },
      styleOverrides: { root: ({ theme }) => theme.unstable_sx(baseButtonSx) },
    },
    MuiAccordion: {
      defaultProps: { elevation: 0 },
      styleOverrides: {
        root: ({ theme }) =>
          theme.unstable_sx({
            border: 1,
            borderColor: "divider",
            borderRadius: tokens.radius.button,
            bgcolor: "transparent",
            "&::before": { display: "none" },
          }),
      },
    },
    MuiOutlinedInput: {
      styleOverrides: {
        root: ({ theme }) => theme.unstable_sx({ borderRadius: tokens.radius.button }),
      },
    },
  },
} satisfies ThemeOptions);

/**
 * A label lowercased to follow other words, such as "Clamp indicator color" in "Custom clamp
 * indicator color", unless its first word is an acronym, such as "CCDS color".
 */
function lowerFirstWord(label: string) {
  const first = label.split(" ")[0];
  if (first.length > 1 && first === first.toUpperCase()) return label;
  return label.charAt(0).toLowerCase() + label.slice(1);
}
