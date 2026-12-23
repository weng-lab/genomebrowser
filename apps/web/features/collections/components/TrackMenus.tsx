"use client";

import Add from "@mui/icons-material/Add";
import ChevronRight from "@mui/icons-material/ChevronRight";
import Divider from "@mui/material/Divider";
import { useState } from "react";
import { MenuAction, MenuSurface } from "../../../shared/ui/ActionMenu";
import { useCollections } from "../CollectionsProvider";
import type { NewTrack, TrackPlace } from "../schema";
import { addLabel, type SessionTracks } from "../sessionTracks";
import type { TrackRow } from "../views";
import { VersionMenu } from "./VersionMenu";

type Anchor = HTMLElement | null;

/** Where tracks go: one of the user's collections, or a new one. */
export type Target = { kind: "collection"; id: string } | { kind: "new" };

/**
 * Copying, moving, reordering, and removing tracks listed in `sourceId`, the user's collection the page
 * shows, or in the Library when there is none. A new collection is named first, so
 * `onNewCollection` receives the tracks it would start with.
 */
export function useTrackActions(
  sourceId: string | undefined,
  onNewCollection: (tracks: NewTrack[]) => void,
) {
  const addTracks = useCollections((state) => state.addTracks);
  const copyTracks = useCollections((state) => state.copyTracks);
  const moveTracks = useCollections((state) => state.moveTracks);
  const reorderTracks = useCollections((state) => state.reorderTracks);
  const removeTracks = useCollections((state) => state.removeTracks);
  const ids = (rows: readonly TrackRow[]) => rows.map(({ id }) => id);
  const copies = (rows: readonly TrackRow[]): NewTrack[] => rows.map(({ entry }) => ({ entry }));
  return {
    copy(rows: readonly TrackRow[], target: Target) {
      if (target.kind === "new") return onNewCollection(copies(rows));
      // oxlint-disable-next-line typescript/no-floating-promises -- Collections operations report failures in the notice and always resolve.
      void (sourceId
        ? copyTracks(sourceId, target.id, ids(rows))
        : addTracks(target.id, copies(rows)));
    },
    move(rows: readonly TrackRow[], targetId: string) {
      // oxlint-disable-next-line typescript/no-floating-promises -- Collections operations report failures in the notice and always resolve.
      if (sourceId) void moveTracks(sourceId, targetId, ids(rows));
    },
    /** Puts the tracks at a place in their collection's order. */
    reorder(rows: readonly TrackRow[], to: TrackPlace) {
      // oxlint-disable-next-line typescript/no-floating-promises -- Collections operations report failures in the notice and always resolve.
      if (sourceId) void reorderTracks(sourceId, ids(rows), to);
    },
    remove(rows: readonly TrackRow[]) {
      // oxlint-disable-next-line typescript/no-floating-promises -- Collections operations report failures in the notice and always resolve.
      if (sourceId) void removeTracks(sourceId, ids(rows));
    },
  };
}

export type TrackActions = ReturnType<typeof useTrackActions>;

type TargetMenuProps = {
  anchor: Anchor;
  /** Copy offers a new collection too. */
  mode: "copy" | "move";
  /** The collection the tracks are in, which is not a target. */
  sourceId: string | undefined;
  onPick: (target: Target) => void;
  onClose: () => void;
  placement?: "side" | "below";
};

/** The collections tracks can be copied or moved to. */
export function TargetMenu({
  anchor,
  mode,
  sourceId,
  onPick,
  onClose,
  placement = "side",
}: TargetMenuProps) {
  const collections = useCollections((state) => state.collections);
  const targets = collections.filter(({ id }) => id !== sourceId);
  // Choosing a target closes the menu first, through the surface's onClose.
  return (
    <MenuSurface
      anchor={anchor}
      open={anchor !== null}
      onClose={onClose}
      label={mode === "copy" ? "Copy to" : "Move to"}
      placement={placement}
    >
      {targets.map(({ id, name }) => (
        <MenuAction key={id} label={name} onClick={() => onPick({ kind: "collection", id })} />
      ))}
      {mode === "copy" && [
        <Divider key="divider" />,
        <MenuAction
          key="new"
          icon={<Add fontSize="small" />}
          label="New collection…"
          onClick={() => onPick({ kind: "new" })}
        />,
      ]}
    </MenuSurface>
  );
}

const chevron = <ChevronRight fontSize="small" sx={{ ml: 2, color: "text.secondary" }} />;

type TrackMenuProps = {
  /** The menu's ID, which the button that opens it names. */
  id: string;
  anchor: Anchor;
  row: TrackRow;
  /** The user's collection the track is in, which offers Move and Remove. */
  sourceId: string | undefined;
  /** Whether the track is already the first or the last of its collection. */
  ends: { first: boolean; last: boolean };
  actions: TrackActions;
  /** Changing the open session's tracks, or undefined while none is open. */
  session: SessionTracks | undefined;
  /** Remove the track from the session, asking first when that takes several tracks. */
  onRemoveFromSession: (rows: TrackRow[]) => void;
  onClose: () => void;
};

/**
 * A track's actions: add it to the open session or remove it, which say why they can't when they
 * can't, or choose between it and another version the session shows, copy it to a collection, or move it within its own or to another, or remove it. Moving it
 * to the top or bottom works however the table is sorted, grouped, or searched.
 */
export function TrackMenu({
  id,
  anchor,
  row,
  sourceId,
  ends,
  actions,
  session,
  onRemoveFromSession,
  onClose,
}: TrackMenuProps) {
  const signedIn = useCollections((state) => state.status !== "signed-out");
  const [submenu, setSubmenu] = useState<{ mode: "versions" | "copy" | "move"; anchor: Anchor }>();
  const sessionItem = sessionMenuItem(session, row);
  const close = () => {
    setSubmenu(undefined);
    onClose();
  };
  return (
    <>
      <MenuSurface
        id={id}
        anchor={anchor}
        open={anchor !== null && !submenu}
        onClose={close}
        label={`Actions for ${row.title}`}
      >
        {row.inSession?.state === "other" && !sessionItem.disabled ? (
          <MenuAction
            keepOpen
            label={sessionItem.label}
            endIcon={chevron}
            onClick={(event) => setSubmenu({ mode: "versions", anchor: event.currentTarget })}
          />
        ) : (
          <MenuAction
            disabled={sessionItem.disabled}
            label={sessionItem.label}
            onClick={() =>
              row.inSession?.state === "this" ? onRemoveFromSession([row]) : session?.add([row])
            }
          />
        )}
        <MenuAction
          disabled={!signedIn}
          keepOpen
          label="Copy to collection"
          endIcon={chevron}
          onClick={(event) => setSubmenu({ mode: "copy", anchor: event.currentTarget })}
        />
        {sourceId && [
          <MenuAction
            key="top"
            disabled={ends.first}
            label="Move to top"
            onClick={() => actions.reorder([row], "start")}
          />,
          <MenuAction
            key="bottom"
            disabled={ends.last}
            label="Move to bottom"
            onClick={() => actions.reorder([row], "end")}
          />,
          <MenuAction
            key="move"
            keepOpen
            label="Move to collection"
            endIcon={chevron}
            onClick={(event) => setSubmenu({ mode: "move", anchor: event.currentTarget })}
          />,
          <MenuAction
            key="remove"
            tone="danger"
            label="Remove from collection"
            onClick={() => actions.remove([row])}
          />,
        ]}
      </MenuSurface>
      {session && (
        <VersionMenu
          row={row}
          session={session}
          collectionId={sourceId}
          onRemove={onRemoveFromSession}
          anchor={submenu?.mode === "versions" ? submenu.anchor : null}
          placement="side"
          onClose={close}
        />
      )}
      <TargetMenu
        anchor={submenu && submenu.mode !== "versions" ? submenu.anchor : null}
        mode={submenu?.mode === "move" ? "move" : "copy"}
        sourceId={sourceId}
        onPick={(target) =>
          submenu?.mode === "move" && target.kind === "collection"
            ? actions.move([row], target.id)
            : actions.copy([row], target)
        }
        onClose={close}
      />
    </>
  );
}

/**
 * The menu's session item for a track: remove it when the session shows it, open the menu of its
 * versions when the session shows another, else add it, or why none can happen now, such as no
 * session open, no room, or an agent in control.
 */
function sessionMenuItem(session: SessionTracks | undefined, row: TrackRow) {
  if (!session) return { label: "Add to session", disabled: true };
  if (!session.locked && row.inSession?.state === "this")
    return { label: "Remove from session", disabled: false };
  if (!session.locked && row.inSession?.state === "other")
    return { label: "Another version in session", disabled: false };
  const add = addLabel(session.planAdd([row]), session.locked);
  return add.disabled ? add : { label: "Add to session", disabled: false };
}
