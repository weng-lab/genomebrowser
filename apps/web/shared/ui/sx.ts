import type { SxProps, Theme } from "@mui/material/styles";

type SxList = Extract<SxProps<Theme>, readonly unknown[]>;

function isSxList(sx: SxProps<Theme>): sx is SxList {
  return Array.isArray(sx);
}

/**
 * The entries of an `sx` prop, so a component can put its own styles first and let the caller's
 * override them: `sx={[ownSx, ...sxEntries(sx)]}`.
 */
export function sxEntries(sx: SxProps<Theme> | undefined): SxList {
  if (sx === undefined) {
    return [];
  }
  return isSxList(sx) ? sx : [sx];
}
