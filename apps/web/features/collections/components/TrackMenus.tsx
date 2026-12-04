"use client";

import Add from "@mui/icons-material/Add";
import ChevronRight from "@mui/icons-material/ChevronRight";
import Divider from "@mui/material/Divider";
import ListItemIcon from "@mui/material/ListItemIcon";
import ListItemText from "@mui/material/ListItemText";
import Menu from "@mui/material/Menu";
import MenuItem from "@mui/material/MenuItem";
import { useState } from "react";
import { useCollections } from "../CollectionsProvider";
import { defaultCollectionName, type NewTrack } from "../schema";
import { newTrack, type TrackRow } from "../views";

type Anchor = HTMLElement | null;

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
  const ids = (rows: readonly TrackRow[]) => rows.map(({ id }) => id);
  return {
    copy(rows: readonly TrackRow[], target: Target) {
      if (target.kind === "new") return onNewCollection(rows.map(newTrack));
      // oxlint-disable-next-line typescript/no-floating-promises -- Collections operations report failures in the notice and always resolve.
      void (target.kind === "collection" && sourceId
        ? copyTracks(sourceId, target.id, ids(rows))
        : addTracks(target.kind === "collection" ? target.id : undefined, rows.map(newTrack)));
    },
    move(rows: readonly TrackRow[], targetId: string) {
      // oxlint-disable-next-line typescript/no-floating-promises -- Collections operations report failures in the notice and always resolve.
      if (sourceId) void moveTracks(sourceId, targetId, ids(rows));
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
  const pick = (target: Target) => {
    onClose();
    onPick(target);
  };
  const offerDefault = mode === "copy" && !collections.some(({ isDefault }) => isDefault);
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
      slotProps={{ list: { "aria-label": mode === "copy" ? "Copy to" : "Move to" } }}
    >
      {offerDefault && (
        <MenuItem onClick={() => pick({ kind: "default" })}>{defaultCollectionName}</MenuItem>
      )}
      {targets.map(({ id, name }) => (
        <MenuItem key={id} onClick={() => pick({ kind: "collection", id })}>
          {name}
        </MenuItem>
      ))}
      {mode === "move" && targets.length === 0 && (
        <MenuItem disabled dense>
          No other collections yet.
        </MenuItem>
      )}
      {mode === "copy" && [
        <Divider key="divider" />,
        <MenuItem key="new" onClick={() => pick({ kind: "new" })}>
          <ListItemIcon>
            <Add fontSize="small" />
          </ListItemIcon>
          <ListItemText>New collection…</ListItemText>
        </MenuItem>,
      ]}
    </Menu>
  );
}

type TrackMenuProps = {
  anchor: Anchor;
  row: TrackRow;
  /** The user's collection the track is in, which offers Move and Remove. */
  sourceId: string | undefined;
  actions: TrackActions;
  onClose: () => void;
};

/** A track's actions: copy it to a collection, or move or remove it from its own. */
export function TrackMenu({ anchor, row, sourceId, actions, onClose }: TrackMenuProps) {
  const signedIn = useCollections((state) => state.status !== "signed-out");
  const [submenu, setSubmenu] = useState<{ mode: "copy" | "move"; anchor: Anchor }>();
  const close = () => {
    setSubmenu(undefined);
    onClose();
  };
  return (
    <>
      <Menu anchorEl={anchor} open={anchor !== null && !submenu} onClose={close}>
        <MenuItem
          disabled={!signedIn}
          onClick={(event) => setSubmenu({ mode: "copy", anchor: event.currentTarget })}
        >
          <ListItemText>Copy to collection</ListItemText>
          <ChevronRight fontSize="small" sx={{ ml: 2, color: "text.secondary" }} />
        </MenuItem>
        {sourceId && [
          <MenuItem
            key="move"
            onClick={(event) => setSubmenu({ mode: "move", anchor: event.currentTarget })}
          >
            <ListItemText>Move to collection</ListItemText>
            <ChevronRight fontSize="small" sx={{ ml: 2, color: "text.secondary" }} />
          </MenuItem>,
          <MenuItem
            key="remove"
            sx={{ color: "error.main" }}
            onClick={() => {
              close();
              actions.remove([row]);
            }}
          >
            Remove from collection
          </MenuItem>,
        ]}
      </Menu>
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
