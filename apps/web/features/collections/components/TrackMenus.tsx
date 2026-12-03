"use client";

import Add from "@mui/icons-material/Add";
import Check from "@mui/icons-material/Check";
import ChevronRight from "@mui/icons-material/ChevronRight";
import Divider from "@mui/material/Divider";
import ListItemIcon from "@mui/material/ListItemIcon";
import ListItemText from "@mui/material/ListItemText";
import ListSubheader from "@mui/material/ListSubheader";
import Menu from "@mui/material/Menu";
import MenuItem from "@mui/material/MenuItem";
import TextField from "@mui/material/TextField";
import { useState } from "react";
import { useSession } from "../../sessions/SessionProvider";
import { useCollections } from "../useCollections";

type Anchor = HTMLElement | null;

/** The open session in this tab, when there is one, to add tracks to. */
export function useOpenSession() {
  const id = useSession((session) => session.active?.id);
  const name = useSession((session) => session.active?.name);
  return id === undefined || name === undefined ? undefined : { id, name };
}

type TrackMenuProps = {
  anchor: Anchor;
  /** The tracks the menu acts on: one row's, or every selected one. */
  trackIds: string[];
  /** The user's collection the menu was opened in, which offers Remove from this collection. */
  collectionId?: string;
  /** Whether the tracks are all the user's own, which offers Delete. */
  deletable: boolean;
  onNewCollection: (trackIds: string[]) => void;
  onDelete: (trackIds: string[]) => void;
  onClose: () => void;
};

/**
 * A track's actions: add it to the open session or another, add it to a collection, take it out
 * of the collection it is listed in, or delete it.
 */
export function TrackMenu({
  anchor,
  trackIds,
  collectionId,
  deletable,
  onNewCollection,
  onDelete,
  onClose,
}: TrackMenuProps) {
  const open = useOpenSession();
  const addToSession = useCollections((state) => state.addToSession);
  const removeFromCollection = useCollections((state) => state.removeFromCollection);
  const signedIn = useCollections((state) => state.status !== "signed-out");
  const [submenu, setSubmenu] = useState<{ kind: "session" | "collection"; anchor: Anchor }>();
  const close = () => {
    setSubmenu(undefined);
    onClose();
  };
  return (
    <>
      <Menu anchorEl={anchor} open={anchor !== null && !submenu} onClose={close}>
        <MenuItem
          disabled={!open}
          onClick={() => {
            close();
            // oxlint-disable-next-line typescript/no-floating-promises -- Collections operations report failures in the notice and always resolve.
            if (open) void addToSession(open, trackIds);
          }}
        >
          Add to current session
        </MenuItem>
        <MenuItem
          disabled={!signedIn}
          onClick={(event) => setSubmenu({ kind: "session", anchor: event.currentTarget })}
        >
          <ListItemText>Add to session</ListItemText>
          <ChevronRight fontSize="small" sx={{ ml: 2, color: "text.secondary" }} />
        </MenuItem>
        <MenuItem
          disabled={!signedIn}
          onClick={(event) => setSubmenu({ kind: "collection", anchor: event.currentTarget })}
        >
          <ListItemText>Add to collection</ListItemText>
          <ChevronRight fontSize="small" sx={{ ml: 2, color: "text.secondary" }} />
        </MenuItem>
        {collectionId && (
          <MenuItem
            sx={{ color: "error.main" }}
            onClick={() => {
              close();
              // oxlint-disable-next-line typescript/no-floating-promises -- Collections operations report failures in the notice and always resolve.
              void removeFromCollection(collectionId, trackIds);
            }}
          >
            Remove from this collection
          </MenuItem>
        )}
        {deletable && (
          <MenuItem
            sx={{ color: "error.main" }}
            onClick={() => {
              close();
              onDelete(trackIds);
            }}
          >
            {trackIds.length === 1 ? "Delete track" : "Delete tracks"}
          </MenuItem>
        )}
      </Menu>
      <SessionMenu
        anchor={submenu?.kind === "session" ? submenu.anchor : null}
        trackIds={trackIds}
        onClose={close}
      />
      <CollectionMenu
        anchor={submenu?.kind === "collection" ? submenu.anchor : null}
        trackIds={trackIds}
        onNewCollection={(ids) => {
          close();
          onNewCollection(ids);
        }}
        onClose={close}
      />
    </>
  );
}

type SubmenuProps = { anchor: Anchor; trackIds: string[]; onClose: () => void };

/** Saved sessions to add tracks to, found by name, or a new one named by the search. */
export function SessionMenu({ anchor, trackIds, onClose }: SubmenuProps) {
  const sessions = useSession((session) => session.sessions);
  const activeId = useSession((session) => session.active?.id);
  const addToSession = useCollections((state) => state.addToSession);
  const startSession = useCollections((state) => state.startSession);
  const [query, setQuery] = useState("");
  const close = () => {
    setQuery("");
    onClose();
  };
  const name = query.trim();
  const matching = sessions.filter((session) =>
    session.name.toLowerCase().includes(name.toLowerCase()),
  );
  return (
    <Menu
      anchorEl={anchor}
      open={anchor !== null}
      onClose={close}
      anchorOrigin={{ vertical: "top", horizontal: "right" }}
      transformOrigin={{ vertical: "top", horizontal: "left" }}
      // The search field takes focus, not the first session.
      autoFocus={false}
      slotProps={{ list: { "aria-label": "Sessions" } }}
    >
      <ListSubheader sx={{ lineHeight: 1, pt: 1, pb: 1 }}>
        <TextField
          // oxlint-disable-next-line jsx-a11y/no-autofocus -- The menu opens to find a session.
          autoFocus
          size="small"
          placeholder="Find or name a session"
          aria-label="Find or name a session"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          // Typing stays in the field rather than moving through the menu.
          onKeyDown={(event) => event.stopPropagation()}
        />
      </ListSubheader>
      {matching.map((session) => (
        <MenuItem
          key={session.id}
          onClick={() => {
            close();
            // oxlint-disable-next-line typescript/no-floating-promises -- Collections operations report failures in the notice and always resolve.
            void addToSession(session, trackIds);
          }}
        >
          <ListItemText>{session.name}</ListItemText>
          {session.id === activeId && <Check fontSize="small" sx={{ ml: 2 }} aria-label="Open" />}
        </MenuItem>
      ))}
      {matching.length === 0 && name && (
        <MenuItem disabled dense>
          No sessions match.
        </MenuItem>
      )}
      <Divider />
      <MenuItem
        onClick={() => {
          close();
          // oxlint-disable-next-line typescript/no-floating-promises -- Collections operations report failures in the notice and always resolve.
          void startSession(name || "New session", trackIds);
        }}
      >
        <ListItemIcon>
          <Add fontSize="small" />
        </ListItemIcon>
        <ListItemText>Create “{name || "New session"}”</ListItemText>
      </MenuItem>
    </Menu>
  );
}

/**
 * The user's collections to add tracks to, checked where they have every one, which takes them
 * out instead, then a new collection.
 */
export function CollectionMenu({
  anchor,
  trackIds,
  onNewCollection,
  onClose,
  placement = "side",
}: SubmenuProps & { onNewCollection: (trackIds: string[]) => void; placement?: "side" | "below" }) {
  const collections = useCollections((state) => state.collections);
  const addToCollection = useCollections((state) => state.addToCollection);
  const removeFromCollection = useCollections((state) => state.removeFromCollection);
  return (
    <Menu
      anchorEl={anchor}
      open={anchor !== null}
      onClose={onClose}
      anchorOrigin={
        placement === "side"
          ? { vertical: "top", horizontal: "right" }
          : { vertical: "bottom", horizontal: "left" }
      }
      transformOrigin={{ vertical: "top", horizontal: "left" }}
      slotProps={{ list: { "aria-label": "Collections" } }}
    >
      {collections.length === 0 && (
        <MenuItem disabled dense>
          No collections yet. Choose New collection.
        </MenuItem>
      )}
      {collections.map((collection) => {
        const holdsAll = trackIds.every((id) => collection.trackIds.includes(id));
        return (
          <MenuItem
            key={collection.id}
            onClick={() => {
              onClose();
              // oxlint-disable-next-line typescript/no-floating-promises -- Collections operations report failures in the notice and always resolve.
              void (holdsAll
                ? removeFromCollection(collection.id, trackIds)
                : addToCollection(collection.id, trackIds));
            }}
          >
            <ListItemText>{collection.name}</ListItemText>
            {holdsAll && <Check fontSize="small" sx={{ ml: 2 }} aria-label="Has these tracks" />}
          </MenuItem>
        );
      })}
      <Divider />
      <MenuItem onClick={() => onNewCollection(trackIds)}>
        <ListItemIcon>
          <Add fontSize="small" />
        </ListItemIcon>
        <ListItemText>New collection</ListItemText>
      </MenuItem>
    </Menu>
  );
}
