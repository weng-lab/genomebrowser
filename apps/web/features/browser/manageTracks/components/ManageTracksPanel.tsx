"use client";

import CreateNewFolder from "@mui/icons-material/CreateNewFolder";
import Sort from "@mui/icons-material/Sort";
import Box from "@mui/material/Box";
import List from "@mui/material/List";
import {
  getTrackBlocks,
  type TrackMoveSource,
  type TrackSet,
  type TrackSortRule,
  type TrackStore,
  type TrackStoreInstance,
} from "@weng-lab/genomebrowser";
import { applyTrackSort } from "@weng-lab/genomebrowser-ui";
import { useId, useMemo, useRef, useState, type ReactNode } from "react";
import { useShallow } from "zustand/react/shallow";
import { Button } from "../../../../shared/ui/Button";
import { DraftSection } from "../../../../shared/ui/DraftSection";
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
import { getSortPreview, notSorted, type SortPreview } from "../sortPreview";
import { useTrackMoves } from "../useTrackMoves";
import { NewTrackSetForm } from "./NewTrackSetForm";
import { TrackDragArea } from "./TrackDragArea";
import { TrackRow } from "./TrackRow";
import { TrackSetSection } from "./TrackSetSection";

export type ManageTracksPanelProps = {
  trackStore: TrackStoreInstance;
  /** The sort form, shown under the header while its Sort button has it open. */
  sortForm: ReactNode;
  /**
   * The sort in the form, not yet applied. While the form is open and the sort would move
   * tracks, the list shows the order it gives, to apply or discard.
   */
  sortRules: readonly TrackSortRule[];
  /** Called once **Apply order** has sorted the tracks by `sortRules`. */
  onSortApplied: () => void;
  /** Called by **Discard**, to clear the sort. */
  onSortDiscarded: () => void;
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

/** Said when a move is tried while the list shows a sort that is not applied. */
const frozenMessage = "Apply or discard the sort to move tracks.";

/** Track IDs, titles, and colors, as one flat list, so the panel renders only when one changes. */
const selectLabels = (state: TrackStore) =>
  state.tracks.flatMap(({ base }) => [base.id, base.title, base.color]);

/**
 * The open session's tracks, in browser order, with each track set's tracks under it: sort
 * them, showing the order a sort gives and what each track sorts by before it is applied, drag
 * them or a set into a new order or into and out of sets, group them in new sets,
 * hide or show and pin or unpin them, open their settings, and remove one or a set from the
 * session, with Undo. Nothing removes every track at once, which would take the ruler too.
 */
export function ManageTracksPanel({
  trackStore,
  sortForm,
  sortRules,
  onSortApplied,
  onSortDiscarded,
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
  const [form, setForm] = useState<OpenForm | null>(null);
  // While the sort form is open with a sort, the order it gives and what each block sorts by.
  // A string, so the panel renders only when either changes, not on each track update.
  const sorting = form?.kind === "sort" && sortRules.length > 0;
  const previewKey = useTrackStore((state) =>
    sorting ? JSON.stringify(getSortPreview(state, sortRules)) : "",
  );
  const preview = useMemo(
    () => (previewKey ? (JSON.parse(previewKey) as SortPreview) : undefined),
    [previewKey],
  );
  // The sort would move tracks, so the list shows its order until it is applied or discarded.
  const pending = preview !== undefined && !sameOrder(preview.order, order);
  const shownTrackOrder = pending ? preview.order : order;
  const blocks = useMemo(
    () => getTrackBlocks({ order: shownTrackOrder, trackSets, pinnedTrackIds }),
    [shownTrackOrder, trackSets, pinnedTrackIds],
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
  const [removal, setRemoval] = useState<Removal>();
  const [failure, setFailure] = useState<Failure>();
  const sortButton = useRef<HTMLButtonElement>(null);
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
  const { moved, announce, move, step } = useTrackMoves({
    trackStore,
    blocks,
    title: sourceTitle,
    canChange,
    report,
    frozen: pending ? frozenMessage : undefined,
  });
  // Applying ends sorting: the form, the draft, and the values close, and focus goes to the
  // button that opens them again. Moves after it stand, since no sort is shown to undo them.
  const applySort = () => {
    if (!canChange())
      return report({
        ok: false,
        error: "An agent has control of the session, so the tracks stay where they are.",
      });
    if (!report(applyTrackSort(trackStore, sortRules))) return;
    setForm(null);
    sortButton.current?.focus();
    announce("Order applied.");
    onSortApplied();
  };
  // The draft and its buttons go, so focus goes to the list.
  const discardSort = () => {
    rowFocus.focusNext(order);
    onSortDiscarded();
  };
  const closeForm = () => {
    if (form?.kind === "set") form.opener?.focus();
    setForm(null);
  };
  // A header button closes its own form, but replaces one a track's menu opened.
  const toggle = (kind: "sort" | "set") => {
    if (form?.kind === kind && !(form.kind === "set" && form.trackId !== undefined)) setForm(null);
    else if (kind === "sort") setForm({ kind });
    else setForm({ kind, opener: setButton.current });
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
      // A set's tracks sort by its first one's values, which its header shows.
      sortValues={trackSet ? undefined : sortValuesOf(trackId)}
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

  /** What a block sorts by, by its first track, while the sort form is open. */
  const sortValuesOf = (firstTrackId: string) => {
    const values = preview?.values[firstTrackId];
    return values === null ? notSorted : values;
  };
  /** A set's first track's values, which it sorts by, and that track's title. */
  const setSortValues = (firstTrackId: string) => {
    const values = preview?.values[firstTrackId];
    if (values === undefined || values === null) return sortValuesOf(firstTrackId);
    const from = title(firstTrackId);
    return values ? `${values} · from ${from}` : `From ${from}`;
  };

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
              controls: form?.kind === "sort" ? sortFormId : undefined,
              ref: sortButton,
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
        {form?.kind === "sort" && (
          <Box id={sortFormId} sx={{ px: 0.5, pb: 1.5 }}>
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
          <SortDraft pending={pending} onApply={applySort} onDiscard={discardSort}>
            {/* Starts afresh with the list when an agent takes control, which ends a drag. */}
            <TrackDragArea
              key={locked ? "locked" : "free"}
              blocks={blocks}
              title={sourceTitle}
              onDrop={move}
              frozen={pending}
            >
              <List
                ref={listRef}
                aria-label={pending ? "Session tracks, sorted order not applied" : "Session tracks"}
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
                      sortValues={setSortValues(trackIds[0])}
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
          </SortDraft>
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

/**
 * The list in a draft, with **Discard** and **Apply order**, while it shows a sort's order that
 * is not applied; otherwise the list alone. The list stays mounted as the draft comes and goes,
 * so its rows keep focus, open menus, and edits.
 */
function SortDraft({
  pending,
  onApply,
  onDiscard,
  children,
}: {
  pending: boolean;
  onApply: () => void;
  onDiscard: () => void;
  children: ReactNode;
}) {
  return (
    <DraftSection
      active={pending}
      title="Sorted order, not applied"
      actions={
        <>
          <Button variant="neutral" size="small" onClick={onDiscard}>
            Discard
          </Button>
          <Button variant="primary" size="small" onClick={onApply}>
            Apply order
          </Button>
        </>
      }
    >
      {children}
    </DraftSection>
  );
}

function sameOrder(a: readonly string[], b: readonly string[]) {
  return a.length === b.length && a.every((id, index) => id === b[index]);
}
