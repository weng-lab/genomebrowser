"use client";

import AddCircleOutline from "@mui/icons-material/AddCircleOutline";
import ContentCopy from "@mui/icons-material/ContentCopy";
import DeleteOutline from "@mui/icons-material/DeleteOutline";
import DriveFileMoveOutlined from "@mui/icons-material/DriveFileMoveOutlined";
import RemoveCircleOutline from "@mui/icons-material/RemoveCircleOutline";
import SwapHoriz from "@mui/icons-material/SwapHoriz";
import Typography from "@mui/material/Typography";
import { useState, type ReactNode } from "react";
import { Button } from "../../../shared/ui/Button";
import { useCollections } from "../CollectionsProvider";
import { addLabel, removeLabel, switchLabel, type SessionTracks } from "../sessionTracks";
import type { TrackRow } from "../views";
import { BarButton, BarDivider, SelectionToolbar } from "./SelectionToolbar";
import { TargetMenu, type TrackActions } from "./TrackMenus";

/**
 * What can be done with the selected tracks at once. Adding them, copying them, and the like
 * clear the selection, except a change to the session that does nothing; `edits`,
 * the controls that change them, for a collection that can be edited, keep it.
 */
export function SelectionBar({
  rows,
  sourceId,
  actions,
  session,
  edits,
  onRemoveFromSession,
  onDone,
}: {
  rows: TrackRow[];
  sourceId: string | undefined;
  actions: TrackActions;
  session: SessionTracks | undefined;
  edits?: ReactNode;
  /** Remove the rows from the session, asking first when that takes more tracks than the rows. */
  onRemoveFromSession: (rows: TrackRow[]) => void;
  onDone: () => void;
}) {
  const signedIn = useCollections((state) => state.status !== "signed-out");
  const [menu, setMenu] = useState<{ mode: "copy" | "move"; anchor: HTMLElement }>();
  const { add, switching, remove } = sessionOffers(rows, session);
  const offers = [add, switching, remove].filter(Boolean).length;
  // The bar's width with every label: its other actions', then each session button's, and more
  // for why the switch can't.
  const labelsFrom = 730 + 185 * offers + (switching?.disabled ? 145 : 0);
  return (
    <SelectionToolbar
      labelsFrom={labelsFrom}
      // Fills the column header row it replaces while rows are selected.
      sx={{ flexGrow: 1, px: 1 }}
    >
      <Typography variant="body2" sx={{ mr: 1 }}>
        {rows.length} selected
      </Typography>
      {add && (
        <BarButton
          icon={<AddCircleOutline />}
          label={add.label}
          alwaysLabeled
          disabled={add.disabled}
          onClick={() => {
            if (session?.add(rows)) onDone();
          }}
        />
      )}
      {switching && (
        <BarButton
          icon={<SwapHoriz />}
          label={switching.label}
          // The first of the session's labels to go, once the other actions are icons.
          labelFrom={labelsFrom - 360}
          disabled={switching.disabled}
          onClick={() => {
            if (session?.switchTo(session.planSwitch(rows).switches)) onDone();
          }}
        />
      )}
      {remove && (
        <BarButton
          icon={<RemoveCircleOutline />}
          label={remove.label}
          alwaysLabeled
          onClick={() => onRemoveFromSession(rows)}
        />
      )}
      <BarDivider />
      <BarButton
        icon={<ContentCopy />}
        label="Copy to"
        name="Copy to collection"
        disabled={!signedIn}
        onClick={(event) => setMenu({ mode: "copy", anchor: event.currentTarget })}
      />
      {sourceId && (
        <>
          <BarButton
            icon={<DriveFileMoveOutlined />}
            label="Move to"
            name="Move to collection"
            onClick={(event) => setMenu({ mode: "move", anchor: event.currentTarget })}
          />
          <BarButton
            icon={<DeleteOutline />}
            label="Remove"
            name="Remove from collection"
            danger
            onClick={() => {
              actions.remove(rows);
              onDone();
            }}
          />
        </>
      )}
      {edits && <BarDivider />}
      {edits}
      <Button size="small" onClick={onDone} sx={{ ml: "auto", minWidth: 0 }}>
        Clear
      </Button>
      <TargetMenu
        anchor={menu?.anchor ?? null}
        mode={menu?.mode ?? "copy"}
        sourceId={sourceId}
        placement="below"
        onPick={(target) => {
          if (menu?.mode === "move" && target.kind === "collection") actions.move(rows, target.id);
          else actions.copy(rows, target);
          onDone();
        }}
        onClose={() => setMenu(undefined)}
      />
    </SelectionToolbar>
  );
}

/**
 * Adding the selected tracks to the open session, switching the tracks it shows other versions of,
 * and removing those it shows. Without a session, the session menu at the top of the page opens
 * one; while an agent has control, none works. Add is left out when the session shows every file,
 * as the others cover them.
 */
function sessionOffers(
  rows: TrackRow[],
  session: SessionTracks | undefined,
): Partial<Record<"add" | "switching" | "remove", { label: string; disabled: boolean }>> {
  if (!session) return { add: { label: "Add to session", disabled: true } };
  if (session.locked) return { add: addLabel({ adding: 0, skipped: 0, room: 0 }, true) };
  const adding = session.planAdd(rows);
  const remove = removeLabel(session.planRemove(rows));
  if (remove.disabled) return { add: addLabel(adding) };
  // Remove, beside it, says how many the session already has.
  const plan = session.planSwitch(rows);
  return {
    ...(adding.adding > 0 && { add: addLabel({ ...adding, skipped: 0 }) }),
    ...(plan.switches.length > 0 && { switching: switchLabel(plan) }),
    remove,
  };
}
