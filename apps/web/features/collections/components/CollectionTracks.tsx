"use client";

import AddCircleOutline from "@mui/icons-material/AddCircleOutline";
import CheckCircle from "@mui/icons-material/CheckCircle";
import type { GridColDef } from "@mui/x-data-grid-premium";
import { useCallback, useId, useMemo, useState, type ReactNode } from "react";
import { InlineAlert } from "../../../shared/ui/InlineAlert";
import { MoreActionsButton } from "../../../shared/ui/MoreActionsButton";
import { libraryTableRow, saved, savedTableRow } from "../collectionRows";
import { useCollections } from "../CollectionsProvider";
import { unsavedMessage } from "../collectionsStore";
import { addOneLabel, type SessionTracks } from "../sessionTracks";
import { tableFields, type TrackTableRow } from "../tableRows";
import { useCollectionEdits } from "../useCollectionEdits";
import { tableOrder } from "../useTableOrdering";
import type { TrackRow } from "../views";
import { CollectionTrackPanel } from "./CollectionTrackPanel";
import { SelectionBar } from "./SelectionBar";
import { SelectionEdits } from "./TrackEditControls";
import { TrackMenu, type TrackActions } from "./TrackMenus";
import { TrackTable, type GridApiRef, type TrackTableOrdering } from "./TrackTable";
import { SessionButton, useVersionMenu, VersionMenu } from "./VersionMenu";

type CollectionTracksProps = {
  apiRef: GridApiRef;
  /** What the table's filter and columns panels open below: the page's buttons for them. */
  panelAnchor: HTMLElement | null;
  /**
   * All of the view's tracks, which the columns and their filters describe, so they stay put
   * while a search hides some.
   */
  tracks: readonly TrackRow[];
  /** The tracks the search shows. */
  rows: readonly TrackRow[];
  /**
   * The metadata fields that group the tracks when the table opens, outermost first. Only read
   * then, so key this by it.
   */
  initialGrouping: readonly string[];
  /** The metadata field whose values name a Library collection's tracks while they're grouped. */
  groupedTrackLabel?: string;
  selected: readonly string[];
  onSelect: (ids: string[]) => void;
  /** The user's collection the tracks are in; the Library's tracks have none. */
  collectionId: string | undefined;
  /** Putting the user's collection in order from the table. */
  ordering?: TrackTableOrdering;
  actions: TrackActions;
  /**
   * Adding to and removing from the open session, or undefined while none is open. With a session,
   * the In session column, pinned at the right, shows how it stands with each row, from the rows'
   * `inSession`, and adds, switches, or removes each; the row menus do too.
   */
  session?: SessionTracks;
  /** Remove rows from the session, asking first when one of them takes several tracks. */
  onRemoveFromSession: (rows: TrackRow[], options?: { clearSelection?: boolean }) => void;
  empty: string;
};
type TracksProps = Omit<CollectionTracksProps, "collectionId">;

/**
 * A collection's tracks, with whether the open session has them, to select and act on, one or many
 * at a time, and to sort, filter, and group from the column menus. The user's own can be edited and
 * put in order where they're listed; the Library's can't.
 */
export function CollectionTracks({ collectionId, ...props }: CollectionTracksProps) {
  return collectionId === undefined ? (
    <LibraryTracks {...props} />
  ) : (
    <OwnTracks {...props} collectionId={collectionId} />
  );
}

/** The Library's tracks. Signed out, there is nothing to act with, so they are only listed. */
function LibraryTracks(props: TracksProps) {
  const { apiRef, panelAnchor, tracks, rows, initialGrouping, selected, onSelect, empty } = props;
  const assembly = useCollections((state) => state.assembly);
  const signedIn = useCollections((state) => state.status !== "signed-out");
  const { sessionColumn, renderActions, menu } = useRowActions(props, undefined);
  const allRows = useMemo(
    () => tracks.map((track) => libraryTableRow(track, assembly)),
    [tracks, assembly],
  );
  const shownRows = useMemo(
    () => rows.map((track) => libraryTableRow(track, assembly)),
    [rows, assembly],
  );
  // In the order the Library's files give them.
  const fields = useMemo(() => tableFields(tracks.map(({ entry }) => entry)), [tracks]);
  return (
    <>
      <TrackTable
        label="Tracks"
        empty={empty}
        apiRef={apiRef}
        panelAnchor={panelAnchor}
        rows={shownRows}
        allRows={allRows}
        fields={fields}
        initialGrouping={initialGrouping}
        groupedTrackLabel={props.groupedTrackLabel}
        selectable={signedIn}
        selected={selected}
        onSelect={onSelect}
        selectionBar={selectionBar(props, undefined)}
        sessionColumn={sessionColumn}
        renderActions={signedIn ? renderActions : undefined}
      />
      {menu}
    </>
  );
}

/** The tracks of one of the user's collections, each edit of which saves once edits pause. */
function OwnTracks({ collectionId, ...given }: TracksProps & { collectionId: string }) {
  const edits = useCollectionEdits(collectionId, given.tracks);
  const { statuses, typeChanges } = edits;
  const props = { ...given, actions: useSavedTypeActions(given.actions, typeChanges) };
  const { apiRef, panelAnchor, tracks, rows, initialGrouping, selected, onSelect, empty } = props;
  const { sessionColumn, renderActions, menu } = useRowActions(props, collectionId);
  const assembly = useCollections((state) => state.assembly);
  const tableRow = useCallback(
    (track: TrackRow) =>
      savedTableRow(
        track,
        assembly,
        statuses.get(track.id) ?? saved,
        typeChanges.get(track.id)?.type,
      ),
    [assembly, statuses, typeChanges],
  );
  const allRows = useMemo(() => tracks.map(tableRow), [tracks, tableRow]);
  const shownRows = useMemo(() => rows.map(tableRow), [rows, tableRow]);
  const chosen = chosenRows(shownRows, selected);
  const refused = allRows.filter(({ status }) => status.kind === "error").map(({ id }) => id);

  function renderDetails(id: string) {
    const row = allRows.find((each) => each.id === id);
    if (!row) return null;
    const { entry } = row.track!;
    const others = chosen.some((each) => each.id === id)
      ? chosen.filter((each) => each.id !== id && each.track!.entry.type === entry.type)
      : [];
    return (
      <CollectionTrackPanel
        id={id}
        entry={entry}
        status={row.status}
        others={others.length}
        onUpdate={(update, all) =>
          edits.update(id, update, all ? others.map((other) => other.id) : [])
        }
        onMetadata={(metadata) => edits.setMetadata(id, metadata)}
        onRetry={() => edits.retry([id])}
        onRevert={() => edits.revert([id])}
      />
    );
  }

  return (
    <>
      {refused.length > 0 && (
        <InlineAlert
          severity="error"
          actionLabel="Try again"
          onAction={() => edits.retry(refused)}
          secondActionLabel="Revert"
          onSecondAction={() => edits.revert(refused)}
          sx={{ mx: 2, mb: 1 }}
        >
          {refused.length === 1
            ? "1 track has a change that isn’t saved."
            : `${refused.length} tracks have changes that aren’t saved.`}
        </InlineAlert>
      )}
      <TrackTable
        label="Tracks"
        empty={empty}
        apiRef={apiRef}
        panelAnchor={panelAnchor}
        rows={shownRows}
        allRows={allRows}
        fields={edits.fields}
        initialGrouping={initialGrouping}
        ordering={props.ordering}
        editing={{
          onEdit: edits.edit,
          onAddField: edits.addField,
          onRenameField: edits.renameField,
          onRemoveField: edits.removeField,
          renderDetails,
        }}
        selected={selected}
        onSelect={onSelect}
        selectionBar={selectionBar(
          props,
          collectionId,
          <SelectionEdits
            rows={chosen}
            fields={edits.fields}
            onEdit={edits.edit}
            onAddField={edits.addField}
          />,
        )}
        sessionColumn={sessionColumn}
        renderActions={renderActions}
      />
      {menu}
    </>
  );
}

/**
 * The actions, less copying or moving a track to another collection while its type is changing or
 * was refused, which the store doesn't know of and would leave behind.
 */
function useSavedTypeActions(
  actions: TrackActions,
  typeChanges: ReadonlyMap<string, unknown>,
): TrackActions {
  const announce = useCollections((state) => state.announce);
  const settled = (tracks: readonly TrackRow[], action: "copied" | "moved") => {
    const titles = tracks.flatMap(({ id, title }) => (typeChanges.has(id) ? [title] : []));
    if (titles.length === 0) return true;
    // oxlint-disable-next-line typescript/no-floating-promises -- Only shows a notice.
    void announce(unsavedMessage(titles, action), { severity: "error" });
    return false;
  };
  return {
    ...actions,
    copy(tracks, target) {
      if (target.kind !== "collection" || settled(tracks, "copied")) actions.copy(tracks, target);
    },
    move(tracks, targetId) {
      if (settled(tracks, "moved")) actions.move(tracks, targetId);
    },
  };
}

/** Selected rows a search hides stay selected, but actions take only the ones shown. */
function chosenRows<Row extends { id: string }>(
  rows: readonly Row[],
  selected: readonly string[],
): Row[] {
  const chosen = new Set(selected);
  return rows.filter(({ id }) => chosen.has(id));
}

/**
 * What to do with the selected tracks, or nothing while none is. They go into the session in the
 * table's order, sorted and grouped as it is.
 */
function selectionBar(
  { apiRef, rows, selected, onSelect, actions, session, onRemoveFromSession }: TracksProps,
  sourceId: string | undefined,
  edits?: ReactNode,
) {
  const chosen = chosenRows(rows, selected);
  if (chosen.length === 0) return undefined;
  return (
    <SelectionBar
      rows={chosen}
      sourceId={sourceId}
      actions={actions}
      session={
        session && {
          ...session,
          add(adding) {
            const places = new Map(tableOrder(apiRef).map((id, index) => [id, index]));
            const place = ({ id }: TrackRow) => places.get(id) ?? places.size;
            return session.add(adding.toSorted((a, b) => place(a) - place(b)));
          },
        }
      }
      edits={edits}
      onRemoveFromSession={(removing) => onRemoveFromSession(removing, { clearSelection: true })}
      onDone={() => onSelect([])}
    />
  );
}

/**
 * What the table offers for each track: its In session column, while a session is open, and the
 * button and menu of its actions. Each stays the same until what it shows changes, as the table's
 * columns are built from them.
 */
function useRowActions(
  { tracks, actions, session, onRemoveFromSession }: TracksProps,
  sourceId: string | undefined,
) {
  const [menu, setMenu] = useState<{ row: TrackRow; anchor: HTMLElement }>();
  const menuId = useId();
  const menuRow = menu?.row.id;
  const sessionColumn = useMemo(
    () => session && inSessionColumn(session, sourceId, onRemoveFromSession),
    [session, sourceId, onRemoveFromSession],
  );
  const renderActions = useCallback(
    ({ id, title, track }: TrackTableRow) => (
      <MoreActionsButton
        label={`Actions for track ${title}`}
        popup="menu"
        controls={menuRow === id ? menuId : undefined}
        onClick={(event) => setMenu({ row: track!, anchor: event.currentTarget })}
      />
    ),
    [menuRow, menuId],
  );
  return {
    sessionColumn,
    renderActions,
    menu: menu && (
      <TrackMenu
        id={menuId}
        anchor={menu.anchor}
        row={menu.row}
        sourceId={sourceId}
        ends={{ first: tracks[0]?.id === menuRow, last: tracks.at(-1)?.id === menuRow }}
        actions={actions}
        session={session}
        onRemoveFromSession={onRemoveFromSession}
        onClose={() => setMenu(undefined)}
      />
    ),
  };
}

/** How the session stands with a track, as the In session column sorts and filters it, in order. */
const standings = { this: "Yes", other: "Another version", none: "No" } as const;
const standingOrder = Object.values(standings);

/**
 * How the open session stands with each track: a check that removes the track from the session, a
 * mark for another version of it, whose menu switches between them, or a button that adds it.
 * Changes to the session change no selection, filter, or grouping.
 */
function inSessionColumn(
  session: SessionTracks,
  collectionId: string | undefined,
  onRemove: (rows: TrackRow[]) => void,
): GridColDef<TrackTableRow> {
  // A track not in the session adds one; the label says why when it can't.
  const blocked = addOneLabel(session);
  return {
    field: "inSession",
    headerName: "In session",
    type: "singleSelect",
    valueOptions: standingOrder,
    // A group's row has no track to show.
    valueGetter: (_, row) => row.inSession && standings[row.inSession.state],
    sortComparator: (a, b) => standingOrder.indexOf(a) - standingOrder.indexOf(b),
    width: 110,
    display: "flex",
    align: "center",
    headerAlign: "center",
    renderCell: ({ row, rowNode }) => {
      if (rowNode.type !== "leaf") return null;
      return (
        <InSessionCell
          row={row.track!}
          session={session}
          blocked={blocked}
          collectionId={collectionId}
          onRemove={onRemove}
        />
      );
    },
  };
}

const looks = {
  add: { icon: <AddCircleOutline fontSize="small" /> },
  remove: { icon: <CheckCircle fontSize="small" />, tone: "primary" },
} as const;

/** A track's button for the session, with the menu it opens for another version. */
function InSessionCell({
  row,
  session,
  blocked,
  collectionId,
  onRemove,
}: {
  row: TrackRow;
  session: SessionTracks;
  blocked: { label: string; disabled: boolean };
  collectionId: string | undefined;
  onRemove: (rows: TrackRow[]) => void;
}) {
  const [menu, setMenu] = useVersionMenu(row);
  return (
    <>
      <SessionButton
        row={row}
        session={session}
        blocked={blocked}
        looks={looks}
        tooltip
        menuOpen={menu !== null}
        onOpenMenu={setMenu}
        onRemove={onRemove}
      />
      {row.inSession?.state === "other" && (
        <VersionMenu
          row={row}
          session={session}
          collectionId={collectionId}
          onRemove={onRemove}
          anchor={menu}
          onClose={() => setMenu(null)}
        />
      )}
    </>
  );
}
