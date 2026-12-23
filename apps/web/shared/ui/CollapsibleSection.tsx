"use client";

import KeyboardArrowDown from "@mui/icons-material/KeyboardArrowDown";
import KeyboardArrowUp from "@mui/icons-material/KeyboardArrowUp";
import Box from "@mui/material/Box";
import ButtonBase, { type ButtonBaseProps } from "@mui/material/ButtonBase";
import List from "@mui/material/List";
import ListItem from "@mui/material/ListItem";
import { useTheme, type SxProps, type Theme } from "@mui/material/styles";
import { useId, type ReactNode } from "react";
import { rowListSx } from "./rowList";

export type CollapsibleSectionProps = {
  /** The members list's accessible name. */
  label: string;
  expanded: boolean;
  onToggle: () => void;
  /** Shown after the chevron, inside the button that toggles the section. */
  title: ReactNode;
  /** Buttons at the header's right end. */
  actions?: ReactNode;
  /** The header's background. */
  tint?: string;
  /** A border color around the header and the rows under it, which sets them apart as one. */
  outline?: string;
  /**
   * More props for the header's toggle button, such as a drag handle's listeners and ref, or
   * keyboard shortcuts. The section keeps its own `onClick` and ARIA state.
   */
  toggleProps?: ButtonBaseProps & { [attribute: `data-${string}`]: string | undefined };
  /** Styles for the whole section, such as dimming it while it is dragged. */
  sx?: SxProps<Theme>;
  children: ReactNode;
};

/**
 * A list item, inside a list styled with `rowListSx`, with a header that collapses or expands
 * the rows under it. The chevron points down while expanded and up while collapsed. Regions
 * shows a region group in one, and Manage tracks a track set.
 */
export function CollapsibleSection({
  label,
  expanded,
  onToggle,
  title,
  actions,
  tint,
  outline,
  toggleProps,
  sx,
  children,
}: CollapsibleSectionProps) {
  const listId = useId();
  return (
    <ListItem
      disablePadding
      sx={[
        {
          display: "block",
          ...(outline
            ? { border: 1, borderColor: outline, borderRadius: 1.5, overflow: "hidden" }
            : {}),
        },
        ...(Array.isArray(sx) ? sx : [sx]),
      ]}
    >
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          gap: 0.25,
          minHeight: 40,
          pr: 0.25,
          borderRadius: 1.5,
          bgcolor: tint,
        }}
      >
        <ButtonBase
          {...toggleProps}
          aria-expanded={expanded}
          aria-controls={expanded ? listId : undefined}
          onClick={onToggle}
          sx={{
            flexGrow: 1,
            justifyContent: "flex-start",
            minWidth: 0,
            alignSelf: "stretch",
            gap: 0.75,
            pl: 0.75,
            borderRadius: 1.5,
          }}
        >
          {expanded ? <KeyboardArrowDown fontSize="small" /> : <KeyboardArrowUp fontSize="small" />}
          {title}
        </ButtonBase>
        {actions}
      </Box>
      {expanded ? (
        <List
          id={listId}
          aria-label={label}
          disablePadding
          // Inset within an outline, so its rows clear it.
          sx={{ ...rowListSx, pt: 0.5, ...(outline ? { px: 0.5, pb: 0.5 } : {}) }}
        >
          {children}
        </List>
      ) : null}
    </ListItem>
  );
}

/**
 * A section's name as a pill, filled with `color` or, without one, gray, for a
 * `CollapsibleSection`'s title. A long name truncates as a whole.
 */
export function SectionPill({ name, color }: { name: string; color?: string | null }) {
  const theme = useTheme();
  return (
    <Box
      component="span"
      sx={{
        minWidth: 0,
        px: 1.25,
        py: 0.5,
        borderRadius: 999,
        bgcolor: color ?? "action.selected",
        color: color ? theme.palette.getContrastText(color) : "text.primary",
        typography: "body2",
        fontWeight: "fontWeightMedium",
        // One line, so a long name with spaces truncates as a whole.
        overflow: "hidden",
        textOverflow: "ellipsis",
        whiteSpace: "nowrap",
      }}
    >
      {name}
    </Box>
  );
}

/** A count after a `CollapsibleSection`'s title, such as of its rows. */
export function SectionCount({ value }: { value: number }) {
  return (
    <Box component="span" sx={{ flexShrink: 0, typography: "body2", color: "text.secondary" }}>
      {value}
    </Box>
  );
}
