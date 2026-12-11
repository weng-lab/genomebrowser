import Typography from "@mui/material/Typography";
import type { SxProps, Theme } from "@mui/material/styles";
import type { ElementType, ReactNode } from "react";
import { tokens } from "./tokens";
import { sxEntries } from "./sx";

export type SectionLabelProps = {
  /** Set so a list can name itself with `aria-labelledby`. */
  id?: string;
  /** A heading level when the label heads a section, such as `h4`. Defaults to `span`. */
  component?: ElementType;
  sx?: SxProps<Theme>;
  children: ReactNode;
};

const labelSx = {
  px: tokens.space.listInsetX,
  pt: 1.25,
  pb: 0.75,
  fontWeight: "fontWeightBold",
  letterSpacing: "0.06em",
  textTransform: "uppercase",
} as const;

/**
 * Bold gray capitals above a list (such as "Recent sessions" or date groups). Its horizontal
 * inset comes from `tokens.space.listInsetX` so it stays aligned with dense list rows and
 * status messages below it. For a section heading with a count or actions, use `SectionHeader`.
 */
export function SectionLabel({ id, component = "span", sx, children }: SectionLabelProps) {
  return (
    <Typography
      id={id}
      component={component}
      variant="caption"
      display="block"
      color="text.secondary"
      sx={[labelSx, ...sxEntries(sx)]}
    >
      {children}
    </Typography>
  );
}
