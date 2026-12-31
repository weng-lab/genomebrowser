"use client";

import Add from "@mui/icons-material/Add";
import FilterList from "@mui/icons-material/FilterList";
import ViewColumnOutlined from "@mui/icons-material/ViewColumnOutlined";
import Box from "@mui/material/Box";
import Breadcrumbs from "@mui/material/Breadcrumbs";
import LinearProgress from "@mui/material/LinearProgress";
import Link from "@mui/material/Link";
import Tooltip from "@mui/material/Tooltip";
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
import { useCollections } from "../CollectionsProvider";
import type { CollectionsState, LibraryLoad } from "../collectionsStore";
import { libraryCollections, type LibraryGroup } from "../library";
import { trashDays, type NewTrack } from "../schema";
import { useSessionTracks, type OpenSession, type SessionTracks } from "../sessionTracks";
import { useTableOrdering } from "../useTableOrdering";
import {
  markInSession,
  searchTracks,
  viewTracks,
  type CollectionsView,
  type TrackRow,
} from "../views";
import { AddTracksDialog } from "./AddTracksDialog";
import { CollectionGrid, LibraryGrid } from "./CollectionGrids";
import { CollectionNameDialog } from "./CollectionNameDialog";
import { CollectionTracks } from "./CollectionTracks";
import { RemoveFromSessionDialog } from "./RemoveFromSessionDialog";
import { useTrackActions } from "./TrackMenus";
import type { GridApiRef } from "./TrackTable";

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

  useEffect(() => void load({ joinInFlight: true }), [load]);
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
  const assembly = useCollections((state) => state.assembly);
  const mismatch = session && session.assembly !== assembly;
  const sessionTracks = useSessionTracks(mismatch ? undefined : session, library);
  const shown = sessionTracks?.tracks;
  // New rows only when the session's tracks change, as a click shouldn't regroup the grid.
  const shownRows = useMemo(() => rows && markInSession(rows, shown), [rows, shown]);
  const actions = useTrackActions(own?.id, (tracks) =>
    setDialog({ kind: "newCollection", tracks }),
  );
  const ordering = useTableOrdering(apiRef, own?.id, rows?.length !== tracks?.length);
  const shownDialog = standingDialog(dialog, session, sessionTracks);
  // Remove the rows from the session, asking first when one of them takes several tracks,
  // which may have different settings. The same function until the session changes, as the
  // grid's columns are built from it.
  const removeFromSession = useCallback(
    (rows: TrackRow[], { clearSelection = false } = {}) => {
      const plan = sessionTracks?.planRemove(rows);
      if (!session || !plan || plan.tracks === 0) return;
      if (plan.asks)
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
          // The built-in collections can't be renamed or deleted.
          own &&
          !own.builtIn && (
            <OwnCollectionMenu
              name={own.name}
              onRename={() => setDialog({ kind: "rename", id: own.id, name: own.name })}
              onDelete={() => setDialog({ kind: "deleteCollection", id: own.id, name: own.name })}
            />
          )
        }
        search={search}
        onSearch={setSearch}
        tools={
          !message && (
            <>
              {ordering?.sorted && (
                <SaveOrderButton complete={ordering.complete} onSave={ordering.save} />
              )}
              <GridTools apiRef={apiRef} columns={rows !== undefined} ref={setPanelAnchor} />
            </>
          )
        }
        actions={<ViewActions view={view} onOpen={(kind) => setDialog({ kind })} />}
      />
      {mismatch && (
        <InlineAlert severity="info">
          Your session uses {session.assembly}. Only {session.assembly} tracks can be added to it.
        </InlineAlert>
      )}
      {own?.builtIn === "defaultTracks" && (
        <Typography variant="body2" color="text.secondary" sx={{ px: 2, pb: 1.5 }}>
          New sessions start with the coordinates ruler and these tracks.
        </Typography>
      )}
      <Box sx={{ flexGrow: 1, minHeight: 0, display: "flex", flexDirection: "column" }}>
        {message ??
          (tracks && shownRows ? (
            <CollectionTracks
              // The table reads its grouping only when it opens, so a Library collection that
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
              collectionId={own?.id}
              ordering={ordering?.table}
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
              empty={
                shelf.length === 0 && !search
                  ? `The Library has no collections for ${assembly} yet.`
                  : emptyText(view, search)
              }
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
        openSession={session}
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
 * removes, and stands only while a row still takes several.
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
    tracks.planRemove(dialog.rows).asks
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
  const rows = useFoundTracks(tracks, search);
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

/**
 * The tracks a search finds, and those it found that an edit has since made it miss, so no row
 * leaves the table while it's edited. Searching for something else looks through them anew.
 */
function useFoundTracks(tracks: TrackRow[] | undefined, search: string) {
  const matches = useMemo(() => tracks && searchTracks(tracks, search), [tracks, search]);
  const [found, setFound] = useState({ search, ids: noIds });
  const known = found.search === search ? found.ids : noIds;
  if (matches && (found.search !== search || matches.some(({ id }) => !known.has(id))))
    setFound({ search, ids: new Set([...known, ...matches.map(({ id }) => id)]) });
  return useMemo(() => tracks?.filter(({ id }) => known.has(id)), [tracks, known]);
}
const noIds: ReadonlySet<string> = new Set();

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
    case "collection":
      return "This collection is empty. Use Add tracks, or copy tracks here from the Library or another collection.";
    case "mine":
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
 * Makes the order the table sorts the collection's tracks in the collection's own, once the table
 * shows them all (`complete`).
 */
function SaveOrderButton({ complete, onSave }: { complete: boolean; onSave: () => void }) {
  return (
    <Tooltip title={complete ? "" : "Clear the search and filters first"}>
      {/* A disabled button hears no pointer, so the tooltip needs its own element. */}
      <span>
        <Button variant="secondary" size="small" disabled={!complete} onClick={onSave}>
          Save as collection order
        </Button>
      </span>
    </Tooltip>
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
  onDelete: () => void;
}) {
  return (
    <ActionMenu label={`Actions for collection ${name}`}>
      <MenuAction label="Rename" onClick={onRename} />
      <MenuAction tone="danger" label="Delete collection" onClick={onDelete} />
    </ActionMenu>
  );
}

function ContentDialogs({
  dialog,
  collectionId,
  session,
  openSession,
  onClose,
  onDone,
}: {
  dialog: Dialog | undefined;
  /** The user's collection the page shows, which Add tracks saves to unless another is chosen. */
  collectionId: string | undefined;
  /** The open session, which a confirmed removal takes tracks from. */
  session: SessionTracks | undefined;
  /** The open session, which Add tracks can add to too. */
  openSession: OpenSession | undefined;
  onClose: () => void;
  onDone: () => void;
}) {
  const createCollection = useCollections((state) => state.createCollection);
  const renameCollection = useCollections((state) => state.renameCollection);
  const deleteCollection = useCollections((state) => state.deleteCollection);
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
        open={dialog?.kind === "addTracks"}
        onClose={onClose}
        target={{ kind: "collection", id: collectionId }}
        session={openSession}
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
