"use client";

import Add from "@mui/icons-material/Add";
import Box from "@mui/material/Box";
import Divider from "@mui/material/Divider";
import MuiLink from "@mui/material/Link";
import List from "@mui/material/List";
import ListItemButton from "@mui/material/ListItemButton";
import ListItemIcon from "@mui/material/ListItemIcon";
import ListItemText from "@mui/material/ListItemText";
import { useId, useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import { useShallow } from "zustand/react/shallow";
import { SectionLabel } from "../../../shared/ui/SectionLabel";
import type { SessionState } from "../session";
import { byRecent } from "../sessionDetails";
import { useSession } from "../SessionProvider";
import { NewSessionForm } from "./NewSessionForm";
import { SessionList, SessionListStatus } from "./SessionList";
import { itemSx, listSx, textSx, useCreateDisabled } from "./sessionListStyles";

/** Other sessions listed beside the open one. */
const RECENT_COUNT = 3;

type SessionMenuProps = {
  /** Called when a session is opened or created, or All sessions chosen, to close the menu. */
  onDone: () => void;
  /** Called when All sessions is chosen, to show every saved session. */
  onAllSessions: () => void;
};

/**
 * Recent sessions with a button to show all of them, then New session, which opens a form below
 * it for the new session's name and assembly.
 */
export function SessionMenu({ onDone, onAllSessions }: SessionMenuProps) {
  const ids = useSession(useShallow(recentIds));
  const labelId = useId();
  // Save times read relative to when the menu opened.
  const [now] = useState(() => new Date());

  return (
    <>
      <SectionLabel id={labelId}>Recent sessions</SectionLabel>
      <SessionList ids={ids} now={now} onOpen={onDone} aria-labelledby={labelId} />
      <SessionListStatus count={ids.length} empty="No saved sessions yet." />
      <MuiLink
        component="button"
        variant="body2"
        underline="hover"
        onClick={() => {
          onDone();
          onAllSessions();
        }}
        sx={allSessionsSx}
      >
        All sessions
      </MuiLink>

      <Divider sx={{ my: 0.25 }} />

      <NewSession onCreate={onDone} />
    </>
  );
}

/**
 * Starts creating a session, while sessions can be created: the button opens the form below it,
 * or closes it. Cancel or Escape closes the form, not the menu, and returns to the button.
 */
function NewSession({ onCreate }: { onCreate: () => void }) {
  const disabled = useCreateDisabled();
  const [creating, setCreating] = useState(false);
  const button = useRef<HTMLDivElement>(null);
  const formId = useId();
  return (
    <>
      <List dense sx={listSx}>
        <ListItemButton
          ref={button}
          disabled={disabled}
          selected={creating}
          aria-expanded={creating}
          aria-controls={creating ? formId : undefined}
          onClick={() => setCreating(!creating)}
          sx={itemSx}
        >
          <ListItemIcon sx={iconSx}>
            <Add fontSize="small" />
          </ListItemIcon>
          <ListItemText primary="New session" />
        </ListItemButton>
      </List>
      {creating && (
        <Box sx={formSx} onKeyDown={keepMenuOpen}>
          <NewSessionForm
            id={formId}
            onCancel={() => {
              button.current?.focus();
              setCreating(false);
            }}
            onCreate={onCreate}
          />
        </Box>
      )}
    </>
  );
}

/** Escape in the form closes only the form, which handles it first. */
function keepMenuOpen(event: KeyboardEvent) {
  if (event.key === "Escape") {
    event.stopPropagation();
  }
}

/** Below the button, inset as far as its highlight. */
const formSx = { px: 1, pb: 1 } as const;

/** The open session's ID first, then the most recently saved others. */
function recentIds({ sessions, active }: SessionState) {
  const others = sessions
    .filter(({ id }) => id !== active?.id)
    .toSorted(byRecent)
    .slice(0, RECENT_COUNT)
    .map(({ id }) => id);
  return active ? [active.id, ...others] : others;
}

/** A row's leading icon, just wide enough for its glyph. */
const iconSx = { minWidth: 28 } as const;

/** Below the rows, lined up with their text. */
const allSessionsSx = { ...textSx, display: "block", pt: 0.25, pb: 1, textAlign: "left" } as const;
