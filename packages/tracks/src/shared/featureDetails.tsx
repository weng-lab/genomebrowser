import { useId, type ReactNode } from "react";
import Box from "@mui/material/Box";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";

export type DetailsField = { label: string; value: string };

/** Labeled values, one per row. Rows without a value are left out. */
export function DetailsFields({ rows }: { rows: readonly DetailsField[] }) {
  return (
    <Box
      component="dl"
      sx={{ m: 0, display: "grid", gridTemplateColumns: "minmax(105px, 1fr) 3fr", gap: 1 }}
    >
      {rows.map(
        ({ label, value }) =>
          value && (
            <Box key={`${label}:${value}`} sx={{ display: "contents" }}>
              <Typography component="dt" variant="body2" color="text.secondary">
                {label}
              </Typography>
              <Typography component="dd" variant="body2" sx={{ m: 0, overflowWrap: "anywhere" }}>
                {value}
              </Typography>
            </Box>
          ),
      )}
    </Box>
  );
}

/**
 * A selected feature's details in a host's container, such as an app's side panel tab: a
 * heading naming the feature over its details. The host names the track.
 */
export function FeatureDetailsPane({
  title,
  color,
  children,
}: {
  title: string;
  /** A swatch beside the title, such as the feature's color in the track. */
  color?: string;
  children: ReactNode;
}) {
  const heading = useId();
  return (
    <Stack component="section" aria-labelledby={heading} spacing={2} sx={{ minWidth: 0 }}>
      <Stack direction="row" spacing={1} sx={{ alignItems: "center", minWidth: 0 }}>
        {color && (
          <Box
            aria-hidden
            sx={{ width: 12, height: 12, borderRadius: 0.5, flexShrink: 0, bgcolor: color }}
          />
        )}
        <Typography id={heading} variant="h6" component="h2" sx={{ overflowWrap: "anywhere" }}>
          {title}
        </Typography>
      </Stack>
      {children}
    </Stack>
  );
}
