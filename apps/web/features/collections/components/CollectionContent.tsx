"use client";

import Add from "@mui/icons-material/Add";
import FilterList from "@mui/icons-material/FilterList";
import MoreVert from "@mui/icons-material/MoreVert";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Breadcrumbs from "@mui/material/Breadcrumbs";
import Button from "@mui/material/Button";
import IconButton from "@mui/material/IconButton";
import LinearProgress from "@mui/material/LinearProgress";
import Link from "@mui/material/Link";
import Menu from "@mui/material/Menu";
import MenuItem from "@mui/material/MenuItem";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { gridPreferencePanelStateSelector, useGridApiRef } from "@mui/x-data-grid-premium";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ConfirmDeleteDialog } from "../../../shared/ui/ConfirmDeleteDialog";
import { AddTracksDialog, type AddTracks } from "../../browser/components/AddTracksDialog";
import { checkTracksFromUrls } from "../../browser/urlTracks";
import { useCollections } from "../CollectionsProvider";
import type { CollectionsState } from "../collectionsStore";
import { libraryCollections } from "../library";
import type { NewTrack } from "../schema";
import {
  entryFromTrack,
  searchTracks,
  viewTracks,
  type CollectionsView,
  type TrackRow,
} from "../views";
import { CollectionGrid, TrackGrid, type GridApiRef } from "./CollectionGrids";
import { CollectionNameDialog } from "./CollectionNameDialog";
import { TargetMenu, useTrackActions, type TrackActions } from "./TrackMenus";

type Dialog =
  | { kind: "newCollection"; tracks?: NewTrack[] }
  | { kind: "rename"; id: string; name: string }
  | { kind: "deleteCollection"; id: string; name: string }
  | { kind: "addTracks" };

type ContentProps = { view: CollectionsView; onSelect: (view: CollectionsView) => void };

/**
 * The page's main area for one view: a header with the view's actions, then its collections or
 * tracks. Tracks can be searched, sorted and filtered from the column menus, and selected to act on
 * together.
 */
export function CollectionContent({ view, onSelect }: ContentProps) {
  const status = useCollections((state) => state.status);
  const load = useCollections((state) => state.load);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<readonly string[]>([]);
  const [dialog, setDialog] = useState<Dialog>();
  const apiRef = useGridApiRef();
  const [filterAnchor, setFilterAnchor] = useState<HTMLElement | null>(null);

  useEffect(() => void load(), [load]);

  const { own, name, rows, collections } = useViewContents(view, search);
  const library = isLibraryView(view);
  const chosen = new Set(selected);
  // Selected rows a search hides stay selected, but actions take only the ones shown.
  const selection = (rows ?? []).filter(({ id }) => chosen.has(id));
  const actions = useTrackActions(own?.id, (tracks) =>
    setDialog({ kind: "newCollection", tracks }),
  );
  // The Library needs no server, so it shows whatever happened to the user's own.
  const message = library ? undefined : statusMessage(status, load);

  return (
    // On the page itself, with no card behind it, as the design draws it.
    <Box sx={{ display: "flex", flexDirection: "column", height: "100%", minHeight: 360 }}>
      <ViewHeader
        title={viewTitle(view, name)}
        onBack={() => onSelect(library ? { kind: "library" } : { kind: "mine" })}
        menu={
          own && (
            <OwnCollectionMenu
              name={own.name}
              onRename={() => setDialog({ kind: "rename", id: own.id, name: own.name })}
              onDelete={() => setDialog({ kind: "deleteCollection", id: own.id, name: own.name })}
            />
          )
        }
        search={search}
        onSearch={setSearch}
        filter={!message && <FilterButton apiRef={apiRef} ref={setFilterAnchor} />}
        actions={<ViewActions view={view} onOpen={(kind) => setDialog({ kind })} />}
      />
      <Box sx={{ flexGrow: 1, minHeight: 0, display: "flex", flexDirection: "column" }}>
        {message ??
          (rows ? (
            <TrackGrid
              apiRef={apiRef}
              filterAnchor={filterAnchor}
              rows={rows}
              selected={selected}
              onSelect={setSelected}
              selectionBar={
                selection.length > 0 && (
                  <SelectionBar
                    rows={selection}
                    sourceId={own?.id}
                    actions={actions}
                    onDone={() => setSelected([])}
                  />
                )
              }
              sourceId={own?.id}
              actions={actions}
              empty={emptyText(view, search)}
            />
          ) : (
            <CollectionGrid
              apiRef={apiRef}
              filterAnchor={filterAnchor}
              collections={collections}
              onOpen={({ id }) => onSelect({ kind: "collection", id })}
              onRename={({ id, name }) => setDialog({ kind: "rename", id, name })}
              onDelete={({ id, name }) => setDialog({ kind: "deleteCollection", id, name })}
              empty={emptyText(view, search)}
            />
          ))}
      </Box>
      <ContentDialogs
        dialog={dialog}
        collectionId={own?.id}
        onClose={() => setDialog(undefined)}
        onDone={() => setSelected([])}
      />
    </Box>
  );
}

/**
 * What the view lists, searched: tracks, or the user's collections. Also the user's collection it
 * shows, and that or the Library collection's name.
 */
function useViewContents(view: CollectionsView, search: string) {
  const assembly = useCollections((state) => state.assembly);
  const collections = useCollections((state) => state.collections);
  const own = view.kind === "collection" ? collections.find(({ id }) => id === view.id) : undefined;
  const libraryName =
    view.kind === "libraryCollection"
      ? libraryCollections(assembly).find(({ id }) => id === view.id)?.name
      : undefined;
  const rows = viewTracks(view, assembly, collections);
  const query = search.trim().toLowerCase();
  return {
    own,
    name: own?.name ?? libraryName,
    rows: rows && searchTracks(rows, search),
    collections: collections.filter(({ name }) => name.toLowerCase().includes(query)),
  };
}

const isLibraryView = (view: CollectionsView) =>
  view.kind === "library" || view.kind === "libraryCollection";

/** Where the view is, as breadcrumbs: its section, then the collection shown. */
function viewTitle(view: CollectionsView, collectionName = ""): string[] {
  switch (view.kind) {
    case "mine":
      return ["My collections"];
    case "collection":
      return ["My collections", collectionName];
    case "library":
      return ["Library"];
    case "libraryCollection":
      return ["Library", collectionName];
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
        <Alert
          severity="error"
          sx={{ m: 2 }}
          action={
            <Button color="inherit" size="small" onClick={() => void retry()}>
              Try again
            </Button>
          }
        >
          Couldn’t load your collections. Check your connection and try again.
        </Alert>
      );
    case "signed-out":
      return (
        <Typography variant="body2" color="text.secondary" sx={{ p: 2 }}>
          Sign in to keep your own collections. The Library is open to everyone.
        </Typography>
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
        <Button variant="outlined" startIcon={<Add />} onClick={() => onOpen("newCollection")}>
          Add collection
        </Button>
      )}
      <Button variant="contained" startIcon={<Add />} onClick={() => onOpen("addTracks")}>
        Add tracks
      </Button>
    </>
  );
}

function ViewHeader({
  title,
  onBack,
  menu,
  search,
  onSearch,
  filter,
  actions,
}: {
  title: string[];
  onBack: () => void;
  menu: ReactNode;
  search: string;
  onSearch: (search: string) => void;
  filter: ReactNode;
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
          {title.length > 1 && (
            <Link
              component="button"
              variant="h6"
              color="text.secondary"
              underline="hover"
              onClick={onBack}
              // A button link sits on the middle by default, below the title's baseline.
              sx={{ fontWeight: "fontWeightRegular", verticalAlign: "baseline" }}
            >
              {title[0]}
            </Link>
          )}
          <Typography variant="h6" component="h2" color="text.primary" noWrap>
            {title.at(-1)}
          </Typography>
        </Breadcrumbs>
        {menu}
      </Box>
      <TextField
        size="small"
        placeholder="Search"
        aria-label="Search"
        value={search}
        onChange={(event) => onSearch(event.target.value)}
        sx={{ width: 220 }}
      />
      {filter}
      {actions}
    </Box>
  );
}

/**
 * Opens the grid's filter panel below itself, the same panel a column menu's Filter opens, or
 * closes it. The panel closes as the pointer comes up outside it, before this button's click, so
 * the click opens the panel only if it was closed when the pointer went down.
 */
function FilterButton({
  apiRef,
  ref,
}: {
  apiRef: GridApiRef;
  ref: (element: HTMLElement | null) => void;
}) {
  const wasOpen = useRef(false);
  return (
    <IconButton
      ref={ref}
      aria-label="Filter"
      title="Filter"
      aria-haspopup="dialog"
      onPointerDown={() => {
        wasOpen.current = apiRef.current ? gridPreferencePanelStateSelector(apiRef).open : false;
      }}
      onClick={() => {
        if (!wasOpen.current) apiRef.current?.showFilterPanel();
        wasOpen.current = false;
      }}
    >
      <FilterList />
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
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const close = () => setAnchor(null);
  return (
    <>
      <IconButton
        size="small"
        aria-label={`Actions for collection ${name}`}
        onClick={(event) => setAnchor(event.currentTarget)}
      >
        <MoreVert fontSize="small" />
      </IconButton>
      <Menu anchorEl={anchor} open={anchor !== null} onClose={close}>
        <MenuItem
          onClick={() => {
            close();
            onRename();
          }}
        >
          Rename
        </MenuItem>
        <MenuItem
          sx={{ color: "error.main" }}
          onClick={() => {
            close();
            onDelete();
          }}
        >
          Delete collection
        </MenuItem>
      </Menu>
    </>
  );
}

/** What can be done with the selected tracks at once. Each action clears the selection. */
function SelectionBar({
  rows,
  sourceId,
  actions,
  onDone,
}: {
  rows: TrackRow[];
  sourceId: string | undefined;
  actions: TrackActions;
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
      <Button
        size="small"
        variant="outlined"
        disabled={!signedIn}
        onClick={(event) => setMenu({ mode: "copy", anchor: event.currentTarget })}
      >
        Copy to collection
      </Button>
      {sourceId && (
        <>
          <Button
            size="small"
            variant="outlined"
            onClick={(event) => setMenu({ mode: "move", anchor: event.currentTarget })}
          >
            Move to collection
          </Button>
          <Button
            size="small"
            variant="outlined"
            color="error"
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
function useSaveFromUrls(collectionId: string | undefined): AddTracks {
  const addTracks = useCollections((state) => state.addTracks);
  return async (requests, signal) => {
    const checked = await checkTracksFromUrls(requests, signal);
    if (!checked.ok) return checked;
    const tracks = checked.tracks.map(({ track }) => ({ entry: entryFromTrack(track) }));
    return (await addTracks(collectionId, tracks))
      ? { ok: true, tracks: checked.tracks.map(({ added }) => added) }
      : { ok: false, code: "NOT_SAVED", error: "The tracks were checked but could not be saved." };
  };
}

function ContentDialogs({
  dialog,
  collectionId,
  onClose,
  onDone,
}: {
  dialog: Dialog | undefined;
  /** The user's collection the page shows, which Add tracks saves to. */
  collectionId: string | undefined;
  onClose: () => void;
  onDone: () => void;
}) {
  const createCollection = useCollections((state) => state.createCollection);
  const renameCollection = useCollections((state) => state.renameCollection);
  const deleteCollection = useCollections((state) => state.deleteCollection);
  const addTracks = useSaveFromUrls(collectionId);
  const starting = dialog?.kind === "newCollection" ? dialog.tracks : undefined;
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
      <ConfirmDeleteDialog
        open={dialog?.kind === "deleteCollection"}
        title={`Delete ${dialog?.kind === "deleteCollection" ? dialog.name : "collection"}?`}
        text="The collection and its tracks are deleted. Sessions keep the tracks they have."
        confirmLabel="Delete collection"
        onConfirm={() => {
          // oxlint-disable-next-line typescript/no-floating-promises -- Collections operations report failures in the notice and always resolve.
          if (dialog?.kind === "deleteCollection") void deleteCollection(dialog.id);
          onDone();
        }}
        onClose={onClose}
      />
      <AddTracksDialog add={addTracks} open={dialog?.kind === "addTracks"} onClose={onClose} />
    </>
  );
}
