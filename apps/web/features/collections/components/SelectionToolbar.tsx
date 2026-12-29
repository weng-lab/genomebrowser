"use client";

import Box from "@mui/material/Box";
import Divider from "@mui/material/Divider";
import type { SxProps, Theme } from "@mui/material/styles";
import Tooltip from "@mui/material/Tooltip";
import {
  createContext,
  useContext,
  useId,
  useState,
  useRef,
  type Dispatch,
  type MouseEvent,
  type ReactNode,
  type SetStateAction,
} from "react";
import { Button } from "../../../shared/ui/Button";

const labelClass = "selection-bar-label";

/**
 * The one button the bar names, if any. The bar holds it rather than each button, so hovering one
 * while another keeps keyboard focus names only the hovered one, rather than both overlapping.
 */
const NamedContext = createContext<
  [named: string | null, setNamed: Dispatch<SetStateAction<string | null>>] | null
>(null);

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
  const named = useState<string | null>(null);
  return (
    <NamedContext.Provider value={named}>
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
    </NamedContext.Provider>
  );
}

/**
 * One of the bar's actions. Where the bar shows only its icon, hovering or focusing it names it in
 * a tooltip at once, as icons alone are hard to tell apart. A disabled one, which takes no focus,
 * is named on hover. The bar names one at a time: the last pointed at or focused.
 */
export function BarButton({
  icon,
  label,
  name = label,
  alwaysLabeled = false,
  labelFrom,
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
  /** The narrowest the bar shows this label, in pixels, for one that stays longer than the rest. */
  labelFrom?: number;
  danger?: boolean;
  /** What it opens, if anything. */
  popup?: "menu" | "dialog";
  open?: boolean;
  controls?: string;
  disabled?: boolean;
  onClick?: (event: MouseEvent<HTMLElement>) => void;
}) {
  const labelRef = useRef<HTMLSpanElement>(null);
  const id = useId();
  const ownNamed = useState<string | null>(null);
  const [namedId, setNamedId] = useContext(NamedContext) ?? ownNamed;
  const named = namedId === id;
  // Unnames this button, leaving alone another named since.
  const unname = () => setNamedId((current) => (current === id ? null : current));
  const button = (
    <Button
      size="small"
      variant={danger ? "danger-ghost" : "neutral"}
      startIcon={icon}
      aria-label={name}
      aria-haspopup={popup}
      aria-expanded={open}
      aria-controls={controls}
      disabled={disabled}
      onClick={(event) => {
        // Clicking opens what it names, so the tooltip goes until the button is pointed at again.
        unname();
        onClick?.(event);
      }}
      sx={{ minWidth: 0, px: 0.75, "& .MuiButton-startIcon": { m: 0 } }}
    >
      {/* The gap is the label's, so none is left beside an icon alone. */}
      <Box
        component="span"
        ref={labelRef}
        className={alwaysLabeled || labelFrom !== undefined ? undefined : labelClass}
        sx={{
          ml: 0.5,
          ...(labelFrom !== undefined && {
            [`@container selection-bar (max-width: ${labelFrom - 1}px)`]: { display: "none" },
          }),
        }}
      >
        {label}
      </Box>
    </Button>
  );
  if (alwaysLabeled) return button;
  return (
    <Tooltip
      title={name}
      // Above, clear of the menus and popovers the bar's buttons open below them.
      placement="top"
      enterDelay={0}
      enterNextDelay={0}
      // It names the button only while its label is hidden, and not over what it opened.
      // A label the bar's container queries hide has `display: none`, so no boxes. While what the
      // button opened is open, MUI reports no closing, so nothing is named then either.
      open={named && !open}
      onOpen={() => {
        if (open) return;
        if (labelRef.current?.getClientRects().length === 0) setNamedId(id);
        else unname();
      }}
      onClose={unname}
    >
      {/* A disabled button takes no pointer, so the tooltip listens on a wrapper, always there so
          that disabling the button doesn't remount it. The button names itself: the explicit
          `aria-label` keeps the tooltip from naming the wrapper too. */}
      <Box component="span" aria-label={undefined} sx={{ display: "inline-flex" }}>
        {button}
      </Box>
    </Tooltip>
  );
}

/** Sets apart the bar's groups, such as what acts on the session from what edits the tracks. */
export function BarDivider() {
  return <Divider orientation="vertical" sx={{ mx: 0.5, height: 20 }} />;
}
