"use client";

import Check from "@mui/icons-material/Check";
import ContentCopy from "@mui/icons-material/ContentCopy";
import DeleteOutline from "@mui/icons-material/DeleteOutline";
import ListItem from "@mui/material/ListItem";
import ListItemButton from "@mui/material/ListItemButton";
import ListItemText from "@mui/material/ListItemText";
import Link from "next/link";
import type { MouseEvent } from "react";
import { ActionMenu, MenuAction } from "../../../shared/ui/ActionMenu";
import type { SessionState } from "../session";
import { formatSavedAt, formatTrackCount } from "../sessionDetails";
import { useSession } from "../SessionProvider";
import { showsSessionInUrl } from "../shownSession";
import { itemSx } from "./sessionListStyles";

type SessionRowProps = {
  id: string;
  /**
   * When the list opened, which save times are relative to. Without it the row leaves out
   * when it was saved, such as in a list grouped by that.
   */
  now?: Date;
  /** Called when the row's link is followed, such as to close the menu. */
  onOpen?: () => void;
};

/**
 * A saved session's link: its name, then its assembly, when it was last saved when `now`
 * is given, and how many tracks it has. The open session is highlighted and checked. Its actions menu copies or deletes it.
 * The link goes to the session's browser, except that a plain click on a page without a session
 * in its URL, such as Collections, opens the session there, so the page stays.
 */
export function SessionRow({ id, now, onOpen }: SessionRowProps) {
  const open = useSession((session) => session.open);
  const find = ({ sessions }: SessionState) => sessions.find((saved) => saved.id === id);
  const name = useSession((session) => find(session)?.name);
  const savedAt = useSession((session) => find(session)?.updatedAt.getTime());
  const assembly = useSession((session) => find(session)?.assembly);
  const trackCount = useSession((session) => find(session)?.trackCount);
  const active = useSession((session) => session.active?.id === id);

  const details =
    assembly !== undefined &&
    savedAt !== undefined &&
    trackCount !== undefined &&
    [assembly, now && formatSavedAt(new Date(savedAt), now), formatTrackCount(trackCount)]
      .filter(Boolean)
      .join(" • ");

  return (
    <ListItem disablePadding secondaryAction={<SessionActions id={id} name={name} />}>
      <ListItemButton
        component={Link}
        href={`/browser/${id}`}
        selected={active}
        aria-current={active ? "page" : undefined}
        onClick={(event: MouseEvent) => {
          onOpen?.();
          if (showsSessionInUrl(window.location.pathname) || opensElsewhere(event)) {
            return;
          }
          event.preventDefault();
          // oxlint-disable-next-line typescript/no-floating-promises -- Session operations observe Effect failures and always resolve.
          void open(id);
        }}
        sx={itemSx}
      >
        <ListItemText
          primary={name}
          secondary={details}
          slotProps={{
            primary: { noWrap: true, sx: { fontWeight: "fontWeightBold" } },
            secondary: { noWrap: true, variant: "caption", display: "block" },
          }}
        />
        {/* After the name, so rows need no icon column before it. */}
        {active && <Check fontSize="small" sx={{ ml: 1, flexShrink: 0, color: "primary.main" }} />}
      </ListItemButton>
    </ListItem>
  );
}

/** Whether a click on a link opens it elsewhere, such as in a new tab. */
const opensElsewhere = (event: MouseEvent) =>
  event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;

/** A session's more-actions button and the menu it opens: save a copy and delete. */
function SessionActions({ id, name }: { id: string; name: string | undefined }) {
  const busy = useSession((session) => session.pending !== undefined);
  const copy = useSession((session) => session.copy);
  const remove = useSession((session) => session.remove);

  return (
    <ActionMenu
      label={`Actions for session ${name}`}
      edge="end"
      disabled={busy}
      // Where focus returns after undoing the session's deletion.
      dataAttributes={{ "data-session-actions": id }}
    >
      <MenuAction
        icon={<ContentCopy fontSize="small" />}
        label="Save a copy"
        onClick={() => {
          // oxlint-disable-next-line typescript/no-floating-promises -- Session operations observe Effect failures and always resolve.
          void copy(id);
        }}
      />
      <MenuAction
        icon={<DeleteOutline fontSize="small" />}
        label="Delete"
        tone="danger"
        onClick={() => {
          // oxlint-disable-next-line typescript/no-floating-promises -- Session operations observe Effect failures and always resolve.
          void remove(id);
        }}
      />
    </ActionMenu>
  );
}
