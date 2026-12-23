import { useId, useState, type ReactNode } from "react";
import Box from "@mui/material/Box";
import Link from "@mui/material/Link";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";

/** A labeled value: text, or a list of names, such as a part's supporting transcripts. */
export type DetailsField = { label: string; value: string | readonly string[] };

/** Labeled values, one per row. Rows without a value are left out. */
export function DetailsFields({ rows }: { rows: readonly DetailsField[] }) {
  return (
    <Box
      component="dl"
      sx={{ m: 0, display: "grid", gridTemplateColumns: "minmax(105px, 1fr) 3fr", gap: 1 }}
    >
      {rows.map(
        ({ label, value }) =>
          // Untyped data, such as a parsed file's, can leave a value missing.
          value &&
          value.length > 0 && (
            <Box key={`${label}:${String(value)}`} sx={{ display: "contents" }}>
              <Typography component="dt" variant="body2" color="text.secondary">
                {label}
              </Typography>
              <Typography component="dd" variant="body2" sx={{ m: 0, overflowWrap: "anywhere" }}>
                {typeof value === "string" ? value : <ShortList names={value} />}
              </Typography>
            </Box>
          ),
      )}
    </Box>
  );
}

/** How many names a long list shows until it's expanded. */
const shortListLength = 3;

/**
 * Names separated by commas. A list longer than three shows the first three and a button that
 * shows the rest, then one that shows three again.
 */
function ShortList({ names }: { names: readonly string[] }) {
  const [expanded, setExpanded] = useState(false);
  const long = names.length > shortListLength;
  const shown = long && !expanded ? names.slice(0, shortListLength) : names;
  return (
    <>
      {shown.join(", ")}
      {long && (
        <>
          {" "}
          <Link
            component="button"
            type="button"
            variant="body2"
            aria-expanded={expanded}
            onClick={() => setExpanded(!expanded)}
            sx={{ verticalAlign: "baseline" }}
          >
            {expanded ? "Show less" : `+${names.length - shortListLength} more`}
          </Link>
        </>
      )}
    </>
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
