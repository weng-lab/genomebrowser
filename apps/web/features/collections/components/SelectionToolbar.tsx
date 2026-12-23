"use client";

import Box from "@mui/material/Box";
import Divider from "@mui/material/Divider";
import type { SxProps, Theme } from "@mui/material/styles";
import type { MouseEvent, ReactNode } from "react";
import { Button } from "../../../shared/ui/Button";

const labelClass = "selection-bar-label";

/**
 * The bar of what can be done with the selected tracks. Its `BarButton`s look alike, each an icon
 * and a short label, and below `labelsFrom` pixels, where the labels no longer fit on one line,
 * they all turn into icons together.
 */
export function SelectionToolbar({
  labelsFrom,
  sx,
  children,
}: {
  /** The narrowest the bar shows labels, in pixels: about as wide as everything in it. */
  labelsFrom: number;
  sx?: SxProps<Theme>;
  children: ReactNode;
}) {
  return (
    <Box
      role="toolbar"
      aria-label="Selection"
      sx={[
        {
          container: "selection-bar / inline-size",
          display: "flex",
          alignItems: "center",
          gap: 0.5,
          minWidth: 0,
          // Where even its icons don't fit, as on a phone, it scrolls.
          overflowX: "auto",
          scrollbarWidth: "none",
          "& > *": { flexShrink: 0 },
          [`@container selection-bar (max-width: ${labelsFrom - 1}px)`]: {
            [`& .${labelClass}`]: { display: "none" },
          },
        },
        ...(Array.isArray(sx) ? sx : [sx]),
      ]}
    >
      {children}
    </Box>
  );
}

/** One of the bar's actions, named in its tooltip where the bar shows only its icon. */
export function BarButton({
  icon,
  label,
  name = label,
  alwaysLabeled = false,
  danger = false,
  popup,
  open,
  controls,
  disabled,
  onClick,
}: {
  icon: ReactNode;
  label: string;
  /** The label in full, such as "Copy to collection" for "Copy to". */
  name?: string;
  /** Keeps the label at any width, for one that says more than its icon, such as a count. */
  alwaysLabeled?: boolean;
  danger?: boolean;
  /** What it opens, if anything. */
  popup?: "menu" | "dialog";
  open?: boolean;
  controls?: string;
  disabled?: boolean;
  onClick?: (event: MouseEvent<HTMLElement>) => void;
}) {
  return (
    <Button
      size="small"
      variant={danger ? "danger-ghost" : "neutral"}
      startIcon={icon}
      aria-label={name}
      title={alwaysLabeled ? undefined : name}
      aria-haspopup={popup}
      aria-expanded={open}
      aria-controls={controls}
      disabled={disabled}
      onClick={onClick}
      sx={{ minWidth: 0, px: 0.75, "& .MuiButton-startIcon": { m: 0 } }}
    >
      {/* The gap is the label's, so none is left beside an icon alone. */}
      <Box component="span" className={alwaysLabeled ? undefined : labelClass} sx={{ ml: 0.5 }}>
        {label}
      </Box>
    </Button>
  );
}

/** Sets apart the bar's groups, such as what acts on the session from what edits the tracks. */
export function BarDivider() {
  return <Divider orientation="vertical" sx={{ mx: 0.5, height: 20 }} />;
}
