"use client";

import Add from "@mui/icons-material/Add";
import FilterList from "@mui/icons-material/FilterList";
import ViewColumnOutlined from "@mui/icons-material/ViewColumnOutlined";
import Box from "@mui/material/Box";
import Breadcrumbs from "@mui/material/Breadcrumbs";
import LinearProgress from "@mui/material/LinearProgress";
import Link from "@mui/material/Link";
import Typography from "@mui/material/Typography";
import {
  GridPreferencePanelsValue,
  gridPreferencePanelStateSelector,
  useGridApiRef,
} from "@mui/x-data-grid-premium";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ActionMenu, MenuAction } from "../../../shared/ui/ActionMenu";
import { Button } from "../../../shared/ui/Button";
import { ConfirmDialog } from "../../../shared/ui/ConfirmDialog";
import { IconButton } from "../../../shared/ui/IconButton";
import { InlineAlert } from "../../../shared/ui/InlineAlert";
import { SearchField } from "../../../shared/ui/SearchField";
import { StatusMessage } from "../../../shared/ui/StatusMessage";
import { AddTracksDialog, type AddTracks } from "../../browser/components/AddTracksDialog";
import { checkTracksFromUrls, type UrlTrackLibrary } from "../../browser/urlTracks";
import { useCollections } from "../CollectionsProvider";
import type { CollectionsState, LibraryLoad } from "../collectionsStore";
import { libraryCollections, type LibraryGroup } from "../library";
import { findLibraryOnlyTrack } from "../libraryOnlyTracks";
import { trashDays, type NewTrack } from "../schema";
import {
  addLabel,
  asksBeforeRemoving,
  removeLabel,
  useSessionTracks,
  type OpenSession,
  type SessionTracks,
} from "../sessionTracks";
import { entryFromTrack } from "../trackEntry";
import {
  markInSession,
  searchTracks,
  viewTracks,
  type CollectionsView,
  type TrackRow,
} from "../views";
import { CollectionGrid, LibraryGrid, TrackGrid, type GridApiRef } from "./CollectionGrids";
import { CollectionNameDialog } from "./CollectionNameDialog";
import { RemoveFromSessionDialog } from "./RemoveFromSessionDialog";
import { TargetMenu, useTrackActions, type TrackActions } from "./TrackMenus";

type Dialog =
  | { kind: "newCollection"; tracks?: NewTrack[] }
  | { kind: "rename"; id: string; name: string }
  | { kind: "deleteCollection"; id: string; name: string }
  | { kind: "addTracks" }
  | {
      kind: "removeFromSession";
      rows: TrackRow[];
      /** Whether removing clears the selection, as the selection bar's actions do. */
      clearSelection: boolean;
      /** The session it asks about, which aborts once another replaces it. */
      signal: AbortSignal;
    };

type ContentProps = {
  view: CollectionsView;
  onSelect: (view: CollectionsView) => void;
  /** The open session, which tracks can be added to, or undefined while none is open. */
  session: OpenSession | undefined;
  /** What the view starts searched for, such as a search the Tracks panel links with. */
  initialSearch?: string;
};

/**
 * The page's main area for one view: a header with the view's actions, then its collections or
 * tracks. Tracks can be searched, sorted and filtered from the column menus, and selected to act on
 * together, such as to add them to the open session, which marks the ones it has.
 */
export function CollectionContent({ view, onSelect, session, initialSearch = "" }: ContentProps) {
  const status = useCollections((state) => state.status);
  const load = useCollections((state) => state.load);
  const loadLibrary = useCollections((state) => state.loadLibrary);
  const [search, setSearch] = useState(initialSearch);
  const [selected, setSelected] = useState<readonly string[]>([]);
  const [dialog, setDialog] = useState<Dialog>();
  const apiRef = useGridApiRef();
  const [panelAnchor, setPanelAnchor] = useState<HTMLElement | null>(null);

  useEffect(() => void load(), [load]);
  // A Library collection's tracks load when it is first shown.
  const libraryId = view.kind === "libraryCollection" ? view.id : undefined;
  useEffect(() => {
    // oxlint-disable-next-line typescript/no-floating-promises -- Library loads report failures in `library` and always resolve.
    if (libraryId) void loadLibrary([libraryId]);
  }, [libraryId, loadLibrary]);

  const {
    own,
    name,
    group,
    libraryLoad,
    tracks,
    grouping,
    groupedTrackLabel,
    rows,
    collections,
    shelf,
  } = useViewContents(view, search);
  const library = isLibraryView(view);
  const sessionTracks = useSessionTracks(session, library);
  const files = sessionTracks?.files;
  // New rows only when the session's files change, as a click shouldn't regroup the grid.
  const shownRows = useMemo(() => rows && markInSession(rows, files), [rows, files]);
  const chosen = new Set(selected);
  // Selected rows a search hides stay selected, but actions take only the ones shown.
  const selection = (shownRows ?? []).filter(({ id }) => chosen.has(id));
  const actions = useTrackActions(own?.id, (tracks) =>
    setDialog({ kind: "newCollection", tracks }),
  );
  const shownDialog = standingDialog(dialog, session, sessionTracks);
  // Remove the rows' files from the session, asking first when one of them has several tracks
  // there, which may have different settings. The same function until the session changes, as
  // the grid's columns are built from it.
  const removeFromSession = useCallback(
    (rows: TrackRow[], { clearSelection = false } = {}) => {
      const plan = sessionTracks?.planRemove(rows);
      if (!session || !plan || plan.tracks === 0) return;
      if (asksBeforeRemoving(plan))
        setDialog({ kind: "removeFromSession", rows, clearSelection, signal: session.signal });
      else if (sessionTracks?.remove(rows) && clearSelection) setSelected([]);
    },
    [session, sessionTracks],
  );
  // The Library needs no server, so it shows whatever happened to the user's own.
  const message = libraryId
    ? libraryLoadMessage(libraryLoad, () => void loadLibrary([libraryId]))
    : library
      ? undefined
      : statusMessage(status, load);

  return (
    // On the page itself, with no card behind it, as the design draws it.
    <Box sx={{ display: "flex", flexDirection: "column", height: "100%", minHeight: 360 }}>
      <ViewHeader
        title={viewTitle(view, name, group)}
        onNavigate={onSelect}
        menu={
          own && (
            <OwnCollectionMenu
              name={own.name}
              onRename={() => setDialog({ kind: "rename", id: own.id, name: own.name })}
              onDelete={
                own.isDefault
                  ? undefined
                  : () => setDialog({ kind: "deleteCollection", id: own.id, name: own.name })
              }
            />
          )
        }
        search={search}
        onSearch={setSearch}
        tools={
          !message && (
            <GridTools apiRef={apiRef} columns={rows !== undefined} ref={setPanelAnchor} />
          )
        }
        actions={<ViewActions view={view} onOpen={(kind) => setDialog({ kind })} />}
      />
      <Box sx={{ flexGrow: 1, minHeight: 0, display: "flex", flexDirection: "column" }}>
        {message ??
          (tracks && shownRows ? (
            <TrackGrid
              // The grid reads its grouping only when it opens, so a Library collection that
              // loads again with another grouping opens a new one.
              key={JSON.stringify(grouping)}
              apiRef={apiRef}
              panelAnchor={panelAnchor}
              tracks={tracks}
              rows={shownRows}
              initialGrouping={grouping}
              groupedTrackLabel={groupedTrackLabel}
              selected={selected}
              onSelect={setSelected}
              selectionBar={
                selection.length > 0 && (
                  <SelectionBar
                    rows={selection}
                    sourceId={own?.id}
                    actions={actions}
                    session={sessionTracks}
                    onRemoveFromSession={(rows) =>
                      removeFromSession(rows, { clearSelection: true })
                    }
                    onDone={() => setSelected([])}
                  />
                )
              }
              sourceId={own?.id}
              actions={actions}
              session={sessionTracks}
              onRemoveFromSession={removeFromSession}
              empty={emptyText(view, search)}
            />
          ) : library ? (
            <LibraryGrid
              apiRef={apiRef}
              panelAnchor={panelAnchor}
              collections={shelf}
              showGroup={view.kind === "library"}
              onOpen={({ id }) => onSelect({ kind: "libraryCollection", id })}
              empty={emptyText(view, search)}
            />
          ) : (
            <CollectionGrid
              apiRef={apiRef}
              panelAnchor={panelAnchor}
              collections={collections}
              onOpen={({ id }) => onSelect({ kind: "collection", id })}
              onRename={({ id, name }) => setDialog({ kind: "rename", id, name })}
              onDelete={({ id, name }) => setDialog({ kind: "deleteCollection", id, name })}
              empty={emptyText(view, search)}
            />
          ))}
      </Box>
      <ContentDialogs
        dialog={shownDialog}
        collectionId={own?.id}
        session={sessionTracks}
        onClose={() => setDialog(undefined)}
        onDone={() => setSelected([])}
      />
    </Box>
  );
}

/**
 * The dialog to show. A question about removing from the session stands only for the session it
 * was asked about, while it is open and no agent has control of it, so confirming never removes
 * tracks from another. It counts the session's tracks as they are now, which is what confirming
 * removes, and stands only while the session still shows one of the files in several tracks.
 */
function standingDialog(
  dialog: Dialog | undefined,
  session: OpenSession | undefined,
  tracks: SessionTracks | undefined,
): Dialog | undefined {
  if (dialog?.kind !== "removeFromSession") return dialog;
  return dialog.signal === session?.signal &&
    !dialog.signal.aborted &&
    tracks &&
    !tracks.locked &&
    asksBeforeRemoving(tracks.planRemove(dialog.rows))
    ? dialog
    : undefined;
}

/** Tracks the grouping of a view that lists none, or none to group by. */
const ungrouped: readonly string[] = [];

/**
 * What the view lists, searched: tracks (`rows`), the user's collections, or the Library's
 * (`shelf`). Also all of the view's tracks and the metadata fields that group them when it opens,
 * the user's collection it shows, that or the Library collection's name, the Library group it is
 * in, and how loading the Library collection's tracks went.
 */
function useViewContents(view: CollectionsView, search: string) {
  const assembly = useCollections((state) => state.assembly);
  const collections = useCollections((state) => state.collections);
  const library = useCollections((state) => state.library);
  const own = view.kind === "collection" ? collections.find(({ id }) => id === view.id) : undefined;
  const shelf = libraryCollections(assembly);
  const curated =
    view.kind === "libraryCollection" ? shelf.find(({ id }) => id === view.id) : undefined;
  const group =
    view.kind === "libraryGroup"
      ? shelf.find(({ group }) => group.id === view.id)?.group
      : curated?.group;
  const libraryLoad = curated && library[curated.id];
  // The same rows until the tracks or the search change, so the grid doesn't sort, filter, and
  // group thousands of tracks again on every render.
  const tracks = useMemo(
    () => viewTracks(view, collections, library),
    [view, collections, library],
  );
  const rows = useMemo(() => tracks && searchTracks(tracks, search), [tracks, search]);
  const query = search.trim().toLowerCase();
  const matches = (...texts: (string | undefined)[]) =>
    texts.some((text) => text?.toLowerCase().includes(query));
  return {
    own,
    name: own?.name ?? curated?.name,
    group,
    libraryLoad,
    tracks,
    grouping: libraryLoad?.status === "ready" ? libraryLoad.grouping : ungrouped,
    groupedTrackLabel: curated?.groupedTrackLabel,
    rows,
    collections: collections.filter(({ name }) => name.toLowerCase().includes(query)),
    shelf: shelf.filter(
      (collection) =>
        (view.kind !== "libraryGroup" || collection.group.id === view.id) &&
        matches(collection.name, collection.description, collection.group.name),
    ),
  };
}

const isLibraryView = (view: CollectionsView) =>
  view.kind === "library" || view.kind === "libraryGroup" || view.kind === "libraryCollection";

/** A breadcrumb: a place above the view, which `view` opens, or the view itself. */
type Crumb = { label: string; view?: CollectionsView };

/** Where the view is, as breadcrumbs: its section, the Library group, then the collection. */
function viewTitle(view: CollectionsView, collectionName = "", group?: LibraryGroup): Crumb[] {
  const library: Crumb = { label: "Library", view: { kind: "library" } };
  switch (view.kind) {
    case "mine":
      return [{ label: "My collections" }];
    case "collection":
      return [{ label: "My collections", view: { kind: "mine" } }, { label: collectionName }];
    case "trash":
      return [{ label: "My collections", view: { kind: "mine" } }, { label: "Recently deleted" }];
    case "library":
      return [{ label: "Library" }];
    case "libraryGroup":
      return [library, { label: group?.name ?? "" }];
    case "libraryCollection":
      return [
        library,
        ...(group
          ? [{ label: group.name, view: { kind: "libraryGroup", id: group.id } } as const]
          : []),
        { label: collectionName },
      ];
  }
}

/** Loading a Library collection's tracks, or failing to, shown in place of them. */
function libraryLoadMessage(load: LibraryLoad | undefined, retry: () => void): ReactNode {
  switch (load?.status) {
    case "ready":
      return undefined;
    case "failed":
      return (
        <InlineAlert severity="error" actionLabel="Try again" onAction={retry} sx={{ m: 2 }}>
          Couldn’t load this collection’s tracks. Check your connection and try again.
        </InlineAlert>
      );
    default:
      return <LinearProgress aria-label="Loading tracks" />;
  }
}

/** What the view's grid says when it lists nothing. */
function emptyText(view: CollectionsView, search: string) {
  if (search) return "Nothing matches that search.";
  switch (view.kind) {
    case "mine":
      return "No collections yet. Use Add collection, or Add tracks to start your default collection.";
    case "collection":
      return "This collection is empty. Use Add tracks, or copy tracks here from the Library or another collection.";
    case "library":
    case "libraryGroup":
      return "No collections here yet.";
    default:
      return "No tracks here yet.";
  }
}

/** Loading, failing to load, or signed out, shown in place of the user's own collections. */
function statusMessage(
  status: CollectionsState["status"],
  retry: () => Promise<void>,
): ReactNode | undefined {
  switch (status) {
    case "loading":
      return <LinearProgress aria-label="Loading your collections" />;
    case "unavailable":
      return (
        <InlineAlert
          severity="error"
          actionLabel="Try again"
          onAction={() => void retry()}
          sx={{ m: 2 }}
        >
          Couldn’t load your collections. Check your connection and try again.
        </InlineAlert>
      );
    case "signed-out":
      return (
        <StatusMessage
          message="Sign in to keep your own collections. The Library is open to everyone."
          sx={{ p: 2 }}
        />
      );
    default:
      return undefined;
  }
}

/** Add collection on the user's collections, and Add tracks to them or one of them. */
function ViewActions({
  view,
  onOpen,
}: {
  view: CollectionsView;
  onOpen: (kind: "newCollection" | "addTracks") => void;
}) {
  const signedIn = useCollections((state) => state.status !== "signed-out");
  if (!signedIn || isLibraryView(view)) return null;
  return (
    <>
      {view.kind === "mine" && (
        <Button variant="secondary" startIcon={<Add />} onClick={() => onOpen("newCollection")}>
          Add collection
        </Button>
      )}
      <Button variant="primary" startIcon={<Add />} onClick={() => onOpen("addTracks")}>
        Add tracks
      </Button>
    </>
  );
}

export function ViewHeader({
  title,
  onNavigate,
  menu,
  search,
  onSearch,
  tools,
  actions,
}: {
  title: Crumb[];
  onNavigate: (view: CollectionsView) => void;
  menu: ReactNode;
  search: string;
  onSearch: (search: string) => void;
  tools: ReactNode;
  actions: ReactNode;
}) {
  return (
    <Box
      sx={{
        display: "flex",
        alignItems: "center",
        flexWrap: "wrap",
        gap: 1.5,
        px: 2,
        py: 1.5,
      }}
    >
      <Box sx={{ display: "flex", alignItems: "center", gap: 0.5, flexGrow: 1, minWidth: 0 }}>
        <Breadcrumbs aria-label="Location">
          {title.slice(0, -1).map(({ label, view }) => (
            <Link
              key={label}
              component="button"
              variant="h6"
              color="text.secondary"
              underline="hover"
              onClick={() => view && onNavigate(view)}
              // A button link sits on the middle by default, below the title's baseline.
              sx={{ fontWeight: "fontWeightRegular", verticalAlign: "baseline" }}
            >
              {label}
            </Link>
          ))}
          <Typography variant="h6" component="h2" color="text.primary" noWrap>
            {title.at(-1)?.label}
          </Typography>
        </Breadcrumbs>
        {menu}
      </Box>
      <SearchField
        placeholder="Search"
        value={search}
        onChange={onSearch}
        fullWidth={false}
        sx={{ width: 220 }}
      />
      {tools}
      {actions}
    </Box>
  );
}

/**
 * The grid's Filter button, and for tracks its Columns button, which open the panels the column
 * menus open, below the buttons (`ref`).
 */
function GridTools({
  apiRef,
  columns,
  ref,
}: {
  apiRef: GridApiRef;
  columns: boolean;
  ref: (element: HTMLElement | null) => void;
}) {
  return (
    <Box ref={ref} sx={{ display: "flex", gap: 0.5 }}>
      <PanelButton
        apiRef={apiRef}
        panel={GridPreferencePanelsValue.filters}
        onOpen={() => apiRef.current?.showFilterPanel()}
        label="Filter"
        icon={<FilterList />}
      />
      {columns && (
        <PanelButton
          apiRef={apiRef}
          panel={GridPreferencePanelsValue.columns}
          onOpen={() => apiRef.current?.showPreferences(GridPreferencePanelsValue.columns)}
          label="Columns"
          icon={<ViewColumnOutlined />}
        />
      )}
    </Box>
  );
}

/**
 * Opens one of the grid's panels, or closes it. An open panel closes as the pointer comes up
 * outside it, before this button's click, so the click opens this button's panel only if it
 * wasn't the one open when the pointer went down.
 */
function PanelButton({
  apiRef,
  panel,
  onOpen,
  label,
  icon,
}: {
  apiRef: GridApiRef;
  panel: GridPreferencePanelsValue;
  onOpen: () => void;
  label: string;
  icon: ReactNode;
}) {
  const wasOpen = useRef(false);
  return (
    <IconButton
      label={label}
      aria-haspopup="dialog"
      onPointerDown={() => {
        const state = apiRef.current ? gridPreferencePanelStateSelector(apiRef) : undefined;
        wasOpen.current = state?.open === true && state.openedPanelValue === panel;
      }}
      onClick={() => {
        if (!wasOpen.current) onOpen();
        wasOpen.current = false;
      }}
    >
      {icon}
    </IconButton>
  );
}

function OwnCollectionMenu({
  name,
  onRename,
  onDelete,
}: {
  name: string;
  onRename: () => void;
  /** Absent for the default collection, which can't be deleted. */
  onDelete?: () => void;
}) {
  return (
    <ActionMenu label={`Actions for collection ${name}`}>
      <MenuAction label="Rename" onClick={onRename} />
      {onDelete && <MenuAction tone="danger" label="Delete collection" onClick={onDelete} />}
    </ActionMenu>
  );
}

/**
 * What can be done with the selected tracks at once. Each action clears the selection, except an
 * add to or removal from the session that changes nothing.
 */
function SelectionBar({
  rows,
  sourceId,
  actions,
  session,
  onRemoveFromSession,
  onDone,
}: {
  rows: TrackRow[];
  sourceId: string | undefined;
  actions: TrackActions;
  session: SessionTracks | undefined;
  /** Remove the rows from the session, asking first when one of their files has several tracks. */
  onRemoveFromSession: (rows: TrackRow[]) => void;
  onDone: () => void;
}) {
  const signedIn = useCollections((state) => state.status !== "signed-out");
  const [menu, setMenu] = useState<{ mode: "copy" | "move"; anchor: HTMLElement }>();
  return (
    // Fills the column header row it replaces while rows are selected.
    <Box
      role="toolbar"
      aria-label="Selection"
      sx={{ display: "flex", alignItems: "center", gap: 1, flexGrow: 1, minWidth: 0, px: 1.25 }}
    >
      <Typography variant="body2" sx={{ mr: 1 }}>
        {rows.length} {rows.length === 1 ? "track" : "tracks"} selected
      </Typography>
      <SessionButtons
        rows={rows}
        session={session}
        onRemove={() => onRemoveFromSession(rows)}
        onAdded={onDone}
      />
      <Button
        size="small"
        variant="secondary"
        disabled={!signedIn}
        onClick={(event) => setMenu({ mode: "copy", anchor: event.currentTarget })}
      >
        Copy to collection
      </Button>
      {sourceId && (
        <>
          <Button
            size="small"
            variant="secondary"
            onClick={(event) => setMenu({ mode: "move", anchor: event.currentTarget })}
          >
            Move to collection
          </Button>
          <Button
            size="small"
            variant="danger-outline"
            onClick={() => {
              actions.remove(rows);
              onDone();
            }}
          >
            Remove from collection
          </Button>
        </>
      )}
      <Button size="small" onClick={onDone} sx={{ ml: "auto" }}>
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
    </Box>
  );
}

/** Add tracks by URL: check them, then save them to `collectionId`, or the default collection. */
function useSaveFromUrls(collectionId: string | undefined, library: UrlTrackLibrary): AddTracks {
  const addTracks = useCollections((state) => state.addTracks);
  return async (requests, signal) => {
    const checked = await checkTracksFromUrls(requests, signal, library);
    if (!checked.ok) return checked;
    // Closing the dialog while the files were checked stops the save before it starts.
    if (signal.aborted)
      return { ok: false, code: "CANCELLED", error: "Adding the tracks was cancelled." };
    const tracks = checked.tracks.map(({ track }) => ({ entry: entryFromTrack(track) }));
    return (await addTracks(collectionId, tracks))
      ? { ok: true, tracks: checked.tracks.map(({ added }) => added) }
      : { ok: false, code: "NOT_SAVED", error: "The tracks were checked but could not be saved." };
  };
}

/**
 * Adding the selected tracks to the open session, and removing those it shows. Without a session,
 * the session menu at the top of the page opens one; while an agent has control, neither works.
 * Add is left out when the session shows every file, as Remove covers them.
 */
function SessionButtons({
  rows,
  session,
  onRemove,
  onAdded,
}: {
  rows: TrackRow[];
  session: SessionTracks | undefined;
  onRemove: () => void;
  onAdded: () => void;
}) {
  if (!session || session.locked)
    return (
      <Button size="small" variant="primary" disabled>
        {session ? addLabel({ adding: 0, skipped: 0, room: 0 }, true).label : "Add to session"}
      </Button>
    );
  const adding = session.planAdd(rows);
  const add = addLabel(adding);
  const remove = removeLabel(session.planRemove(rows));
  return (
    <>
      {(adding.adding > 0 || remove.disabled) && (
        <Button
          size="small"
          variant="primary"
          disabled={add.disabled}
          onClick={() => {
            if (session.add(rows)) onAdded();
          }}
        >
          {add.label}
        </Button>
      )}
      {!remove.disabled && (
        <Button size="small" variant="secondary" onClick={onRemove}>
          {remove.label}
        </Button>
      )}
    </>
  );
}

function ContentDialogs({
  dialog,
  collectionId,
  session,
  onClose,
  onDone,
}: {
  dialog: Dialog | undefined;
  /** The user's collection the page shows, which Add tracks saves to. */
  collectionId: string | undefined;
  /** The open session, which a confirmed removal takes tracks from. */
  session: SessionTracks | undefined;
  onClose: () => void;
  onDone: () => void;
}) {
  const createCollection = useCollections((state) => state.createCollection);
  const renameCollection = useCollections((state) => state.renameCollection);
  const deleteCollection = useCollections((state) => state.deleteCollection);
  const assembly = useCollections((state) => state.assembly);
  const library = { assembly, findTrack: findLibraryOnlyTrack };
  const addTracks = useSaveFromUrls(collectionId, library);
  const starting = dialog?.kind === "newCollection" ? dialog.tracks : undefined;
  const removing = dialog?.kind === "removeFromSession" ? dialog : undefined;
  // As the session's tracks are now, which confirming removes.
  const removePlan = removing && session?.planRemove(removing.rows);
  return (
    <>
      <CollectionNameDialog
        open={dialog?.kind === "newCollection"}
        title="New collection"
        text={
          starting?.length
            ? `The collection starts with copies of the ${starting.length === 1 ? "track" : `${starting.length} tracks`} you chose.`
            : "Name your collection. Then add tracks to it, or copy them here from the Library or another collection."
        }
        confirmLabel="Create collection"
        onConfirm={async (name) => {
          const created = await createCollection(name, starting);
          if (created) onDone();
          return created !== undefined;
        }}
        onClose={onClose}
      />
      <CollectionNameDialog
        open={dialog?.kind === "rename"}
        title="Rename collection"
        text="Enter a new name for this collection."
        defaultName={dialog?.kind === "rename" ? dialog.name : ""}
        confirmLabel="Save name"
        onConfirm={(name) =>
          dialog?.kind === "rename" ? renameCollection(dialog.id, name) : Promise.resolve(false)
        }
        onClose={onClose}
      />
      <ConfirmDialog
        open={dialog?.kind === "deleteCollection"}
        title={`Delete ${dialog?.kind === "deleteCollection" ? dialog.name : "collection"}?`}
        text={`The collection and its tracks go to Recently deleted, where you can restore them for ${trashDays} days. Sessions keep the tracks they have.`}
        confirmLabel="Delete collection"
        tone="danger"
        onConfirm={() => {
          // oxlint-disable-next-line typescript/no-floating-promises -- Collections operations report failures in the notice and always resolve.
          if (dialog?.kind === "deleteCollection") void deleteCollection(dialog.id);
          onDone();
        }}
        onClose={onClose}
      />
      <AddTracksDialog
        add={addTracks}
        library={library}
        open={dialog?.kind === "addTracks"}
        onClose={onClose}
      />
      <RemoveFromSessionDialog
        open={dialog?.kind === "removeFromSession"}
        plan={removePlan}
        onConfirm={() => {
          if (removing && session?.remove(removing.rows) && removing.clearSelection) onDone();
        }}
        onClose={onClose}
      />
    </>
  );
}
