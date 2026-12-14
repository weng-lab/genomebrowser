import type { ReactNode } from "react";
import { styled } from "@mui/material/styles";
import type { CSSInterpolation } from "@mui/material/styles";
import Typography from "@mui/material/Typography";

declare module "@mui/material/styles" {
  interface Components<Theme = unknown> {
    /**
     * Theme styles for `TrackSettingsSection`, every section of a track's settings. `root` is
     * the fieldset and `title` is its legend.
     */
    GbTrackSettingsSection?: {
      styleOverrides?: Partial<
        Record<"root" | "title", CSSInterpolation | ((props: { theme: Theme }) => CSSInterpolation)>
      >;
    };
  }
}

export type TrackSettingsSectionProps = {
  /** The visible legend. */
  title: string;
  children: ReactNode;
  /** The section's accessible name, when it should differ from its title. */
  "aria-label"?: string;
};

// Named slots let a host's theme restyle every section, the modules' and core's alike.
const Root = styled("fieldset", { name: "GbTrackSettingsSection", slot: "Root" })(({ theme }) => ({
  border: `1px solid ${theme.palette.divider}`,
  borderRadius: theme.shape.borderRadius,
  display: "grid",
  gap: theme.spacing(1.25),
  margin: 0,
  minWidth: 0,
  // The top keeps the fieldset's own padding, below its legend.
  paddingBottom: theme.spacing(1.25),
  paddingInline: theme.spacing(1.25),
}));

// The cast keeps Typography's `component` prop, which `styled` drops from its types.
const Title = styled(Typography, { name: "GbTrackSettingsSection", slot: "Title" })(
  ({ theme }) => ({ padding: theme.spacing(0, 0.5) }),
) as typeof Typography;

/** A titled group of a track's settings: a fieldset and its legend. */
export function TrackSettingsSection({
  title,
  children,
  "aria-label": label,
}: TrackSettingsSectionProps) {
  return (
    <Root aria-label={label}>
      <Title component="legend" variant="subtitle2">
        {title}
      </Title>
      {children}
    </Root>
  );
}
