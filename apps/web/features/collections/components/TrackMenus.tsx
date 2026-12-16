"use client";

import Add from "@mui/icons-material/Add";
import ChevronRight from "@mui/icons-material/ChevronRight";
import Divider from "@mui/material/Divider";
import { useState } from "react";
import { MenuAction, MenuSurface } from "../../../shared/ui/ActionMenu";
import { useCollections } from "../CollectionsProvider";
import { defaultCollectionName } from "../schema";
import type { NewTrack } from "../schema";
import { addLabel } from "../sessionTracks";
import type { SessionTracks } from "../sessionTracks";
import { newTrack } from "../views";
import type { TrackRow } from "../views";

type Anchor = HTMLElement | null;

const ids = (rows: readonly TrackRow[]) => rows.map(({ id }) => id);

/** Where tracks go: one of the user's collections, the default one before it exists, or a new one. */
export type Target = { kind: "collection"; id: string } | { kind: "default" } | { kind: "new" };

/**
 * Copying, moving, and removing tracks listed in `sourceId`, the user's collection the page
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
  const removeTracks = useCollections((state) => state.removeTracks);
  return {
    copy(rows: readonly TrackRow[], target: Target) {
      if (target.kind === "new") {
        return onNewCollection(rows.map(newTrack));
      }
      // oxlint-disable-next-line typescript/no-floating-promises -- Collections operations report failures in the notice and always resolve.
      void (target.kind === "collection" && sourceId
        ? copyTracks(sourceId, target.id, ids(rows))
        : addTracks(target.kind === "collection" ? target.id : undefined, rows.map(newTrack)));
    },
    move(rows: readonly TrackRow[], targetId: string) {
      if (sourceId) {
        // oxlint-disable-next-line typescript/no-floating-promises -- Collections operations report failures in the notice and always resolve.
        void moveTracks(sourceId, targetId, ids(rows));
      }
    },
    remove(rows: readonly TrackRow[]) {
      if (sourceId) {
        // oxlint-disable-next-line typescript/no-floating-promises -- Collections operations report failures in the notice and always resolve.
        void removeTracks(sourceId, ids(rows));
      }
    },
  };
}

export type TrackActions = ReturnType<typeof useTrackActions>;

type TargetMenuProps = {
  anchor: Anchor;
  /** Copy offers the default collection before it exists, and a new collection. */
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
  const offerDefault = mode === "copy" && !collections.some(({ isDefault }) => isDefault);
  // Choosing a target closes the menu first, through the surface's onClose.
  return (
    <MenuSurface
      anchor={anchor}
      open={anchor !== null}
      onClose={onClose}
      label={mode === "copy" ? "Copy to" : "Move to"}
      placement={placement}
    >
      {offerDefault && (
        <MenuAction label={defaultCollectionName} onClick={() => onPick({ kind: "default" })} />
      )}
      {targets.map(({ id, name }) => (
        <MenuAction key={id} label={name} onClick={() => onPick({ kind: "collection", id })} />
      ))}
      {mode === "move" && targets.length === 0 && (
        <MenuAction disabled label="No other collections yet." onClick={() => {}} />
      )}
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
  actions: TrackActions;
  /** Adding to and removing from the open session, or undefined while none is open. */
  session: SessionTracks | undefined;
  /** Remove the track from the session, asking first when its file has several tracks there. */
  onRemoveFromSession: (rows: TrackRow[]) => void;
  onClose: () => void;
};

/**
 * A track's actions: add it to the open session or remove it, which say why they can't when they
 * can't, copy it to a collection, or move or remove it from its own.
 */
export function TrackMenu({
  id,
  anchor,
  row,
  sourceId,
  actions,
  session,
  onRemoveFromSession,
  onClose,
}: TrackMenuProps) {
  const signedIn = useCollections((state) => state.status !== "signed-out");
  const [submenu, setSubmenu] = useState<{ mode: "copy" | "move"; anchor: Anchor }>();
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
        <MenuAction
          disabled={sessionItem.disabled}
          label={sessionItem.label}
          onClick={() => (row.inSession ? onRemoveFromSession([row]) : session?.add([row]))}
        />
        <MenuAction
          disabled={!signedIn}
          keepOpen
          label="Copy to collection"
          endIcon={chevron}
          onClick={(event) => setSubmenu({ mode: "copy", anchor: event.currentTarget })}
        />
        {sourceId && [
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
      <TargetMenu
        anchor={submenu?.anchor ?? null}
        mode={submenu?.mode ?? "copy"}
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
 * The menu's session item for a track: remove it when the session shows its file, else add it, or
 * why neither can happen now, such as no session open, no room, or an agent in control.
 */
function sessionMenuItem(session: SessionTracks | undefined, row: TrackRow) {
  if (!session) {
    return { label: "Add to session", disabled: true };
  }
  if (row.inSession && !session.locked) {
    return { label: "Remove from session", disabled: false };
  }
  const add = addLabel(session.planAdd([row]), session.locked);
  return add.disabled ? add : { label: "Add to session", disabled: false };
}
