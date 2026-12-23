import { useId, useState, type ComponentProps, type ReactNode } from "react";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Link from "@mui/material/Link";
import SvgIcon from "@mui/material/SvgIcon";
import Stack from "@mui/material/Stack";
import Tooltip from "@mui/material/Tooltip";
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
  link,
  children,
}: {
  title: string;
  /** A swatch beside the title, such as the feature's color in the track. */
  color?: string;
  /**
   * A page about the feature, such as its entry in a database, that a button across from the title
   * opens in a new tab. `label` names the button, and `icon`, such as the site's logo, shows on
   * it in place of an open-in-new-tab icon.
   */
  link?: { href: string; label: string; icon?: ReactNode };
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
        {/* Growing, the title pushes the link's button to the row's far end. */}
        <Typography
          id={heading}
          variant="h6"
          component="h2"
          sx={{ flexGrow: 1, overflowWrap: "anywhere" }}
        >
          {title}
        </Typography>
        {link && (
          <Tooltip title={link.label}>
            {/* Outlined, so the icon reads as a button to press rather than a picture. */}
            <Button
              component="a"
              href={link.href}
              target="_blank"
              rel="noopener noreferrer"
              variant="outlined"
              size="small"
              aria-label={`${link.label} (opens in a new tab)`}
              sx={{ flexShrink: 0, minWidth: 0, px: 1, py: 0.25, borderRadius: 2 }}
            >
              {link.icon ?? <OpenInNewIcon fontSize="small" />}
            </Button>
          </Tooltip>
        )}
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
