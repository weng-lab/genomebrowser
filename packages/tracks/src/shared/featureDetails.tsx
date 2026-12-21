import { useId, type ComponentProps, type ReactNode } from "react";
import Box from "@mui/material/Box";
import Link from "@mui/material/Link";
import SvgIcon from "@mui/material/SvgIcon";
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
  href,
  children,
}: {
  title: string;
  /** A swatch beside the title, such as the feature's color in the track. */
  color?: string;
  /** A page about the feature, such as its entry in a database, that the title opens in a new tab. */
  href?: string;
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
        <Typography variant="h6" component="h2" sx={{ overflowWrap: "anywhere" }}>
          {href ? (
            // A flex row underlines the title, not the gap or icon after it.
            <Link
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              sx={{ display: "inline-flex", alignItems: "center", gap: 0.5 }}
            >
              {/* The section is named by the title alone, without the link's new-tab hint. */}
              <span id={heading}>{title}</span>
              <OpenInNewIcon titleAccess="opens in a new tab" sx={{ fontSize: "0.75em" }} />
            </Link>
          ) : (
            <span id={heading}>{title}</span>
          )}
        </Typography>
      </Stack>
      {children}
    </Stack>
  );
}

function OpenInNewIcon(props: ComponentProps<typeof SvgIcon>) {
  return (
    <SvgIcon {...props}>
      <path d="M19 19H5V5h7V3H5c-1.11 0-2 .9-2 2v14c0 1.1.89 2 2 2h14c1.1 0 2-.9 2-2v-7h-2zM14 3v2h3.59l-9.83 9.83 1.41 1.41L19 6.41V10h2V3z" />
    </SvgIcon>
  );
}
