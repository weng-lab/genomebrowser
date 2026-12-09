"use client";

import DeleteOutline from "@mui/icons-material/DeleteOutline";
import PushPin from "@mui/icons-material/PushPin";
import PushPinOutlined from "@mui/icons-material/PushPinOutlined";
import Box from "@mui/material/Box";
import FormHelperText from "@mui/material/FormHelperText";
import Typography from "@mui/material/Typography";
import { createTheme, ThemeProvider, type ThemeOptions } from "@mui/material/styles";
import { TrackSettingsFields, useTrackSettingsActions } from "@weng-lab/genomebrowser";
import {
  TrackSettingsColorFieldProvider,
  type TrackSettingsColorFieldProps,
} from "@weng-lab/genomebrowser-tracks/shared";
import { useState } from "react";
import { swatchColors } from "../../../shared/ui/color";
import { SectionHeader } from "../../../shared/ui/SectionHeader";
import { SwatchPicker } from "../../../shared/ui/SwatchPicker";
import { theme } from "../../../shared/ui/theme";
import { baseButtonSx, tokens } from "../../../shared/ui/tokens";

/**
 * A track's settings in its right panel tab: the track's title with Pin and Remove, then its
 * settings, metadata, and image download, under headings set apart by space, with colors
 * chosen from the app's swatches. The browser renders it into the tab, so it has the browser's
 * stores. Its theme reaches only the pane, so the browser's settings windows and other track
 * forms in the app keep their look.
 */
export function TrackSettingsPane({ trackId }: { trackId: string }) {
  const { title, isPinned, pinLabel, isInteractionBlocked, togglePin, remove } =
    useTrackSettingsActions(trackId);
  // The browser renders the pane only while the track exists; this narrows the title's type.
  if (title === undefined) return null;
  return (
    <ThemeProvider theme={paneTheme}>
      {/* One column that may shrink below its content, such as a long title, to the panel. */}
      <Box sx={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 1 }}>
        <SectionHeader
          title={title}
          component="h2"
          actions={[
            {
              // Its name says what it does next, Pin or Unpin, and its icon fills while pinned.
              id: "pin",
              label: pinLabel,
              icon: isPinned ? <PushPin /> : <PushPinOutlined />,
              disabled: isInteractionBlocked,
              onClick: togglePin,
            },
            {
              label: "Remove track",
              icon: <DeleteOutline />,
              destructive: true,
              disabled: isInteractionBlocked,
              onClick: remove,
            },
          ]}
        />
        <TrackSettingsColorFieldProvider component={TrackColorField}>
          <TrackSettingsFields trackId={trackId} />
        </TrackSettingsColorFieldProvider>
      </Box>
    </ThemeProvider>
  );
}

/** A track color as the app's swatches, with any other color from the + picker. */
function TrackColorField({ label, value, disabled, onCommit }: TrackSettingsColorFieldProps) {
  // Why the last choice was refused, while the color it was refused for still shows.
  const [failure, setFailure] = useState<{ value: string; error: string }>();
  const error = failure?.value === value && !disabled ? failure.error : undefined;
  return (
    <Box sx={{ display: "grid", gap: 1, minWidth: 0 }}>
      {/* The swatches' group is named by the label already. */}
      <Typography variant="caption" color="text.secondary" aria-hidden>
        {label}
      </Typography>
      <SwatchPicker
        label={label}
        customLabel={`Custom ${label.charAt(0).toLowerCase()}${label.slice(1)}`}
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
 * The app theme for the pane: each settings section as a heading over its fields, set apart by
 * space rather than a box, and the packages' buttons and fields in the app's shapes, as the
 * app's own `Button` and `TextField` draw them.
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
    MuiOutlinedInput: {
      styleOverrides: {
        root: ({ theme }) => theme.unstable_sx({ borderRadius: tokens.radius.button }),
      },
    },
  },
} satisfies ThemeOptions);
