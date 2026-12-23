"use client";

import CreateNewFolder from "@mui/icons-material/CreateNewFolder";
import Sort from "@mui/icons-material/Sort";
import Box from "@mui/material/Box";
import List from "@mui/material/List";
import {
  getTrackBlocks,
  type TrackMoveSource,
  type TrackSet,
  type TrackStore,
  type TrackStoreInstance,
} from "@weng-lab/genomebrowser";
import { useId, useMemo, useRef, useState, type ReactNode } from "react";
import { useShallow } from "zustand/react/shallow";
import { neighbors, useRowFocus } from "../../../../shared/ui/rowFocus";
import { rowListSx } from "../../../../shared/ui/rowList";
import { EmptyState } from "../../../../shared/ui/EmptyState";
import { SectionHeader } from "../../../../shared/ui/SectionHeader";
import { StatusSnackbar } from "../../../../shared/ui/StatusSnackbar";
import { visuallyHidden } from "../../../../shared/ui/theme";
import { UndoSnackbar } from "../../../../shared/ui/UndoSnackbar";
import {
  createTrackSet,
  moveToTrackSet,
  newTrackSetTitle,
  removedLabel,
  removeTracks,
  restoreTracks,
  takeOutOfTrackSet,
  togglePinned,
  type RemovedTracks,
  type TrackListResult,
} from "../trackList";
import { useTrackMoves } from "../useTrackMoves";
import { NewTrackSetForm } from "./NewTrackSetForm";
import { TrackDragArea } from "./TrackDragArea";
import { TrackRow } from "./TrackRow";
import { TrackSetSection } from "./TrackSetSection";

export type ManageTracksPanelProps = {
  trackStore: TrackStoreInstance;
  /** The sort form, shown under the header while its Sort button has it open. */
  sortForm: ReactNode;
  /** Opens a track's settings tab. */
  onOpenTrackSettings: (trackId: string) => void;
  /** Opens a track set's settings tab. */
  onOpenTrackSetSettings: (trackSetId: string) => void;
  /**
   * Whether an agent holds control. The tab is inert then, but a track's menu or a set's
   * confirmation renders outside it, so the list starts afresh, which closes them.
   */
  locked: boolean;
  /**
   * Whether the session can change now. Undo runs from a notice outside the panel, and a
   * removal can be confirmed just as an agent takes control, so both ask.
   */
  canChange: () => boolean;
};

/** The form open under the header: the sort, or a new set, which starts with `trackId`. */
type OpenForm = { kind: "sort" } | { kind: "set"; trackId?: string; opener: HTMLElement | null };

/** The last removal, which its notice offers to undo. */
type Removal = { id: string; message: string; removed: RemovedTracks };

/** The last failure, which its notice reports. */
type Failure = { id: string; message: string };

/** Track IDs, titles, and colors, as one flat list, so the panel renders only when one changes. */
const selectLabels = (state: TrackStore) =>
  state.tracks.flatMap(({ base }) => [base.id, base.title, base.color]);

/**
 * The open session's tracks, in browser order, with each track set's tracks under it: sort
 * them, drag them or a set into a new order or into and out of sets, group them in new sets,
 * hide or show and pin or unpin them, open their settings, and remove one or a set from the
 * session, with Undo. Nothing removes every track at once, which would take the ruler too.
 */
export function ManageTracksPanel({
  trackStore,
  sortForm,
  onOpenTrackSettings,
  onOpenTrackSetSettings,
  locked,
  canChange,
}: ManageTracksPanelProps) {
  const useTrackStore = trackStore;
  // Not the tracks themselves, which change as the browser pans, such as their heights.
  const flatLabels = useTrackStore(useShallow(selectLabels));
  const order = useTrackStore((state) => state.order);
  const trackSets = useTrackStore((state) => state.trackSets);
  const pinnedTrackIds = useTrackStore((state) => state.pinnedTrackIds);
  const hiddenTrackIds = useTrackStore((state) => state.hiddenTrackIds);
  const labels = useMemo(() => {
    const byId = new Map<string, { title: string; color: string }>();
    for (let index = 0; index < flatLabels.length; index += 3)
      byId.set(flatLabels[index], { title: flatLabels[index + 1], color: flatLabels[index + 2] });
    return byId;
  }, [flatLabels]);
  const blocks = useMemo(
    () => getTrackBlocks({ order, trackSets, pinnedTrackIds }),
    [order, trackSets, pinnedTrackIds],
  );
  const hidden = useMemo(() => new Set(hiddenTrackIds), [hiddenTrackIds]);
  const pinned = useMemo(() => new Set(pinnedTrackIds), [pinnedTrackIds]);
  // A pinned set takes no tracks in until it is unpinned.
  const unpinnedSets = useMemo(
    () =>
      blocks.flatMap(({ trackSet, pinned: setPinned }) =>
        trackSet && !setPinned ? [trackSet] : [],
      ),
    [blocks],
  );
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  const [form, setForm] = useState<OpenForm | null>(null);
  // The sort form stays mounted, though hidden, once opened, so closing it or opening the new
  // set form keeps an unapplied sort. Closing the tab discards it.
  const [sortMounted, setSortMounted] = useState(false);
  const [removal, setRemoval] = useState<Removal>();
  const [failure, setFailure] = useState<Failure>();
  const setButton = useRef<HTMLButtonElement>(null);
  const sortFormId = useId();
  const setFormId = useId();
  const listRef = useRef<HTMLUListElement>(null);
  const rowFocus = useRowFocus(listRef, setButton);
  // Every track as the list shows it, which focus moves through when rows leave.
  const shownOrder = blocks.flatMap(({ trackIds }) => trackIds);
  const title = (trackId: string) => labels.get(trackId)?.title ?? trackId;
  const sourceTitle = (source: TrackMoveSource) =>
    source.kind === "set"
      ? (trackSets.find(({ id }) => id === source.id)?.title ?? source.id)
      : title(source.id);

  const report = (result: TrackListResult) => {
    if (!result.ok) setFailure({ id: crypto.randomUUID(), message: result.error });
    return result.ok;
  };
  const remove = (trackIds: readonly string[]) => {
    if (!canChange())
      return report({
        ok: false,
        error: "An agent has control of the session, so the tracks stay.",
      });
    const names = trackIds.map(title);
    const result = removeTracks(trackStore, trackIds);
    if (!result.ok) return report(result);
    setRemoval({
      id: crypto.randomUUID(),
      message: `Removed ${removedLabel(names)} from the session.`,
      removed: result.removed,
    });
    return true;
  };
  const undo = () => {
    const last = removal;
    setRemoval(undefined);
    if (!last) return;
    if (!canChange())
      return report({
        ok: false,
        error: "An agent has control of the session, so the tracks stay removed.",
      });
    report(restoreTracks(trackStore, last.removed));
  };
  const { moved, move, step } = useTrackMoves({
    trackStore,
    blocks,
    title: sourceTitle,
    canChange,
    report,
  });
  const closeForm = () => {
    if (form?.kind === "set") form.opener?.focus();
    setForm(null);
  };
  // A header button closes its own form, but replaces one a track's menu opened.
  const toggle = (kind: "sort" | "set") => {
    if (form?.kind === kind && !(form.kind === "set" && form.trackId !== undefined)) setForm(null);
    else if (kind === "sort") {
      setSortMounted(true);
      setForm({ kind });
    } else setForm({ kind, opener: setButton.current });
  };
  const toggleCollapsed = (trackSetId: string) => {
    const next = new Set(collapsed);
    if (!next.delete(trackSetId)) next.add(trackSetId);
    setCollapsed(next);
  };

  const row = (trackId: string, trackSet: TrackSet | undefined) => (
    <TrackRow
      key={trackId}
      id={trackId}
      title={title(trackId)}
      color={labels.get(trackId)?.color}
      hidden={hidden.has(trackId)}
      // A track in a set pins with the whole set.
      pinned={(trackSet?.trackIds ?? [trackId]).some((id) => pinned.has(id))}
      trackSet={trackSet}
      trackSets={unpinnedSets}
      onOpenSettings={onOpenTrackSettings}
      actionsRef={rowFocus.actionsRef(trackId)}
      onToggleHidden={(id, value) => report(trackStore.getState().setTrackVisibility(id, !value))}
      onTogglePinned={() => report(togglePinned(trackStore, trackSet?.trackIds ?? [trackId]))}
      // Its menu's button goes with the row, so focus goes to a neighbor's.
      onRemove={(id) => {
        rowFocus.focusNext(neighbors(shownOrder, [id]));
        remove([id]);
      }}
      // It mounts again in its new place, and focus goes with it.
      onMoveToSet={(id, setId) => {
        rowFocus.focusNext([id]);
        report(moveToTrackSet(trackStore, id, setId));
      }}
      onTakeOutOfSet={(id) => {
        rowFocus.focusNext([id]);
        report(takeOutOfTrackSet(trackStore, id));
      }}
      onNewSet={(id, opener) => setForm({ kind: "set", trackId: id, opener })}
      onStep={(id, direction) => step({ kind: "track", id }, direction)}
    />
  );

  // The tracks a new set can take: those in no set, which include any whose menu opened it.
  const candidates =
    form?.kind === "set"
      ? blocks
          .filter(({ trackSet }) => trackSet === undefined)
          .map(({ id }) => ({ id, title: title(id) }))
      : [];

  return (
    <Box sx={{ display: "flex", flexDirection: "column", flexGrow: 1, minHeight: 0 }}>
      <Box sx={{ px: 1.5, pt: 1.5, pb: 1 }}>
        <SectionHeader
          title="Tracks"
          count={order.length || undefined}
          actions={[
            {
              label: "Sort tracks",
              icon: <Sort />,
              onClick: () => toggle("sort"),
              expanded: form?.kind === "sort",
              controls: sortMounted ? sortFormId : undefined,
            },
            {
              label: "New track set",
              icon: <CreateNewFolder />,
              onClick: () => toggle("set"),
              expanded: form?.kind === "set",
              controls: form?.kind === "set" ? setFormId : undefined,
              ref: setButton,
            },
          ]}
        />
      </Box>
      {/* The forms scroll with the list, so a tall sort still reaches its buttons. */}
      <Box sx={{ flexGrow: 1, minHeight: 0, overflow: "auto", px: 1 }}>
        {sortMounted && (
          <Box id={sortFormId} hidden={form?.kind !== "sort"} sx={{ px: 0.5, pb: 1.5 }}>
            {sortForm}
          </Box>
        )}
        {form?.kind === "set" && (
          <Box sx={{ px: 0.5, pb: 1.5 }}>
            <NewTrackSetForm
              // A new opening, such as from another track's menu, starts over.
              key={form.trackId ?? ""}
              id={setFormId}
              defaultTitle={newTrackSetTitle(trackSets)}
              candidates={candidates}
              initialTrackIds={form.trackId === undefined ? [] : [form.trackId]}
              onCreate={({ title: setTitle, trackIds }) => {
                const result = createTrackSet(trackStore, setTitle, trackIds);
                if (!result.ok) return result.error;
                // The track whose menu opened the form moves into the set, and focus with it.
                if (form.trackId !== undefined && trackIds.includes(form.trackId)) {
                  rowFocus.focusNext([form.trackId]);
                  setForm(null);
                } else closeForm();
                return undefined;
              }}
              onCancel={closeForm}
            />
          </Box>
        )}
        {blocks.length > 0 ? (
          // Starts afresh with the list when an agent takes control, which ends a drag.
          <TrackDragArea
            key={locked ? "locked" : "free"}
            blocks={blocks}
            title={sourceTitle}
            onDrop={move}
          >
            <List
              ref={listRef}
              aria-label="Session tracks"
              // Takes focus when no shown row can take over from one that left.
              tabIndex={-1}
              disablePadding
              sx={{ ...rowListSx, mx: 0.5 }}
            >
              {blocks.map(({ id, trackSet, trackIds, pinned: blockPinned }) =>
                trackSet ? (
                  <TrackSetSection
                    key={id}
                    trackSet={trackSet}
                    pinned={blockPinned}
                    expanded={!collapsed.has(id)}
                    onToggle={() => toggleCollapsed(id)}
                    onTogglePinned={() => report(togglePinned(trackStore, trackIds))}
                    onRename={(name) =>
                      report(trackStore.getState().updateTrackSet(id, { title: name }))
                    }
                    onToggleHidden={(value) =>
                      report(trackStore.getState().updateTrackSet(id, { visible: !value }))
                    }
                    onOpenSettings={() => onOpenTrackSetSettings(id)}
                    // Its tracks mount again on their own, and focus goes to the first.
                    onUngroup={() => {
                      rowFocus.focusNext(trackIds);
                      report(trackStore.getState().ungroupTrackSet(id));
                    }}
                    // Its menu's button goes with it, so focus goes to a neighbor's.
                    onRemove={() => {
                      rowFocus.focusNext(neighbors(shownOrder, trackIds));
                      remove(trackIds);
                    }}
                    onStep={(direction) => step({ kind: "set", id }, direction)}
                  >
                    {trackIds.map((trackId) => row(trackId, trackSet))}
                  </TrackSetSection>
                ) : (
                  row(id, undefined)
                ),
              )}
            </List>
          </TrackDragArea>
        ) : (
          <Box sx={{ px: 1 }}>
            <EmptyState
              title="No tracks in this session"
              description="Add tracks from the Add tracks panel."
            />
          </Box>
        )}
      </Box>
      <Box role="status" sx={visuallyHidden}>
        {moved}
      </Box>
      <UndoSnackbar
        id={removal?.id}
        message={removal?.message ?? ""}
        onUndo={undo}
        onClose={() => setRemoval(undefined)}
        focusAfterUndo={() => listRef.current}
      />
      <StatusSnackbar
        id={failure?.id}
        message={failure?.message ?? ""}
        severity="error"
        onClose={() => setFailure(undefined)}
      />
    </Box>
  );
}
