"use client";

import Add from "@mui/icons-material/Add";
import Check from "@mui/icons-material/Check";
import MoreVert from "@mui/icons-material/MoreVert";
import SortIcon from "@mui/icons-material/Sort";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Breadcrumbs from "@mui/material/Breadcrumbs";
import Button from "@mui/material/Button";
import Checkbox from "@mui/material/Checkbox";
import IconButton from "@mui/material/IconButton";
import LinearProgress from "@mui/material/LinearProgress";
import Link from "@mui/material/Link";
import ListItemText from "@mui/material/ListItemText";
import ListSubheader from "@mui/material/ListSubheader";
import Menu from "@mui/material/Menu";
import MenuItem from "@mui/material/MenuItem";
import Paper from "@mui/material/Paper";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { useEffect, useState, type ReactNode } from "react";
import { ConfirmDeleteDialog } from "../../../shared/ui/ConfirmDeleteDialog";
import { AddTracksDialog, type AddTracks } from "../../browser/components/AddTracksDialog";
import { checkTracksFromUrls } from "../../browser/urlTracks";
import type { CollectionsState } from "../collectionsStore";
import { libraryCollections } from "../library";
import { useCollections } from "../useCollections";
import {
  arrangeTracks,
  collectionRows,
  entryFromTrack,
  trackRows,
  viewTrackIds,
  type CollectionRow,
  type CollectionsView,
  type SortField,
  type TrackRow,
  type TrackSort,
} from "../views";
import { CollectionNameDialog } from "./CollectionNameDialog";
import { CollectionMenu, SessionMenu, TrackMenu, useOpenSession } from "./TrackMenus";

type Dialog =
  | { kind: "newCollection"; trackIds?: string[] }
  | { kind: "rename"; id: string; name: string }
  | { kind: "deleteCollection"; id: string; name: string }
  | { kind: "deleteTracks"; ids: string[]; label: string }
  | { kind: "addTracks" };

type ContentProps = { view: CollectionsView; onSelect: (view: CollectionsView) => void };

/**
 * The page's main area for one view: a header with the view's actions, then its collections or
 * tracks, which can be searched, sorted, and selected to act on together.
 */
export function CollectionContent({ view, onSelect }: ContentProps) {
  const status = useCollections((state) => state.status);
  const load = useCollections((state) => state.load);
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<TrackSort>({ field: undefined, descending: false });
  const [selected, setSelected] = useState<readonly string[]>([]);
  const [dialog, setDialog] = useState<Dialog>();

  useEffect(() => void load(), [load]);

  const { own, name, rows, groups } = useViewContents(view, search, sort);
  const library = isLibraryView(view);
  const shown = new Set((rows ?? groups ?? []).map(({ id }) => id));
  const selection = selected.filter((id) => shown.has(id));
  const toggle = (id: string) =>
    setSelected((current) =>
      current.includes(id) ? current.filter((other) => other !== id) : [...current, id],
    );
  // The Library needs no server, so it shows whatever happened to the user's own.
  const message = library ? undefined : statusMessage(status, load);
  const addTracks = useSaveFromUrls(own?.id);

  return (
    <Paper variant="outlined" sx={{ display: "flex", flexDirection: "column", minHeight: "100%" }}>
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
        sort={view.kind === "mine" ? undefined : sort}
        onSort={setSort}
        actions={<ViewActions view={view} onOpen={(kind) => setDialog({ kind })} />}
      />
      {selection.length > 0 && (
        <SelectionBar
          ids={selection}
          groups={groups}
          rows={rows}
          collectionId={own?.id}
          onNewCollection={(trackIds) => setDialog({ kind: "newCollection", trackIds })}
          onDelete={(deleting) => setDialog(deleting)}
          onClear={() => setSelected([])}
        />
      )}
      {message ??
        (groups ? (
          <CollectionTable
            rows={groups}
            selected={selection}
            onToggle={toggle}
            onToggleAll={(all) => setSelected(all ? groups.map(({ id }) => id) : [])}
            onOpen={(row) =>
              onSelect(row.ungrouped ? { kind: "ungrouped" } : { kind: "collection", id: row.id })
            }
            onRename={(row) => setDialog({ kind: "rename", id: row.id, name: row.name })}
            onDelete={(row) => setDialog({ kind: "deleteCollection", id: row.id, name: row.name })}
            empty={emptyText(view, search)}
          />
        ) : (
          rows && (
            <TrackTable
              rows={rows}
              selected={selection}
              onToggle={toggle}
              onToggleAll={(all) => setSelected(all ? rows.map(({ id }) => id) : [])}
              collectionId={own?.id}
              onNewCollection={(trackIds) => setDialog({ kind: "newCollection", trackIds })}
              onDelete={(deleteIds) => setDialog(deleteTracksDialog(deleteIds, rows))}
              empty={emptyText(view, search)}
            />
          )
        ))}
      <ContentDialogs
        dialog={dialog}
        onClose={() => setDialog(undefined)}
        addTracks={addTracks}
        onDeleted={() => setSelected([])}
      />
    </Paper>
  );
}

/**
 * What the view lists, searched and sorted: tracks, or the user's collections on My tracks. Also
 * the user's collection it shows, and that or the Library collection's name.
 */
function useViewContents(view: CollectionsView, search: string, sort: TrackSort) {
  const assembly = useCollections((state) => state.assembly);
  const tracks = useCollections((state) => state.tracks);
  const collections = useCollections((state) => state.collections);
  const own = view.kind === "collection" ? collections.find(({ id }) => id === view.id) : undefined;
  const libraryName =
    view.kind === "libraryCollection"
      ? libraryCollections(assembly).find(({ id }) => id === view.id)?.name
      : undefined;
  const ids = viewTrackIds(view, assembly, tracks, collections);
  const query = search.trim().toLowerCase();
  return {
    own,
    name: own?.name ?? libraryName,
    rows: ids && arrangeTracks(trackRows(ids, tracks), search, sort),
    groups:
      view.kind === "mine"
        ? collectionRows(tracks, collections).filter(({ name }) =>
            name.toLowerCase().includes(query),
          )
        : undefined,
  };
}

/** Add tracks by URL: check them, then save them as the user's own, and to `collectionId`. */
function useSaveFromUrls(collectionId: string | undefined): AddTracks {
  const saveTracks = useCollections((state) => state.saveTracks);
  return async (requests, signal) => {
    const checked = await checkTracksFromUrls(requests, signal);
    if (!checked.ok) return checked;
    const entries = checked.tracks.map(({ track }) => entryFromTrack(track));
    return (await saveTracks(entries, collectionId))
      ? { ok: true, tracks: checked.tracks.map(({ added }) => added) }
      : { ok: false, code: "NOT_SAVED", error: "The tracks were checked but could not be saved." };
  };
}

const isLibraryView = (view: CollectionsView) =>
  view.kind === "library" || view.kind === "libraryCollection";

/** Where the view is, as breadcrumbs: its section, then the collection shown. */
function viewTitle(view: CollectionsView, collectionName = ""): string[] {
  switch (view.kind) {
    case "mine":
      return ["My tracks"];
    case "ungrouped":
      return ["My tracks", "Ungrouped"];
    case "collection":
      return ["My tracks", collectionName];
    case "library":
      return ["Library"];
    case "libraryCollection":
      return ["Library", collectionName];
  }
}

/** What the view's table says when it lists nothing. */
function emptyText(view: CollectionsView, search: string) {
  if (search) return "Nothing matches that search.";
  switch (view.kind) {
    case "mine":
      return "No collections yet. Use Add collection.";
    case "collection":
      return "This collection is empty. Go to My tracks or Library, select tracks and choose Add to collection.";
    case "ungrouped":
      return "Every track you saved is in a collection.";
    default:
      return "No tracks here yet.";
  }
}

/** Confirm deleting tracks, named by its title when there is one. */
function deleteTracksDialog(ids: string[], rows: readonly TrackRow[]): Dialog {
  return {
    kind: "deleteTracks",
    ids,
    label:
      ids.length === 1
        ? (rows.find(({ id }) => id === ids[0])?.title ?? "this track")
        : `${ids.length} tracks`,
  };
}

/**
 * What the selection acts on: its tracks, where selected collections stand for every track they
 * hold, and the deletion to confirm, if it can be deleted.
 */
function selectionTargets(
  ids: string[],
  groups: readonly CollectionRow[] | undefined,
  rows: readonly TrackRow[] | undefined,
) {
  const chosen = new Set(ids);
  if (groups) {
    const chosenGroups = groups.filter(({ id }) => chosen.has(id));
    return {
      trackIds: [...new Set(chosenGroups.flatMap(({ trackIds }) => trackIds))],
      hasLibrary: false,
      deletion: collectionDeletion(chosenGroups),
    };
  }
  const chosenRows = (rows ?? []).filter(({ id }) => chosen.has(id));
  const hasLibrary = chosenRows.some(({ library }) => library);
  return {
    trackIds: ids,
    hasLibrary,
    deletion: hasLibrary ? undefined : deleteTracksDialog(ids, chosenRows),
  };
}

/** Confirm deleting one collection; Ungrouped is not one to delete. */
function collectionDeletion(chosen: readonly CollectionRow[]): Dialog | undefined {
  const [only, ...others] = chosen;
  return only && others.length === 0 && !only.ungrouped
    ? { kind: "deleteCollection", id: only.id, name: only.name }
    : undefined;
}

/** "1 track", "2 tracks". */
const count = (n: number, noun: string) => `${n} ${n === 1 ? noun : `${noun}s`}`;

/** Loading, failing to load, or signed out, shown in place of the user's own tracks. */
function statusMessage(
  status: CollectionsState["status"],
  retry: () => Promise<void>,
): ReactNode | undefined {
  switch (status) {
    case "loading":
      return <LinearProgress aria-label="Loading your tracks" />;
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
          Couldn’t load your tracks. Check your connection and try again.
        </Alert>
      );
    case "signed-out":
      return (
        <Typography variant="body2" color="text.secondary" sx={{ p: 2 }}>
          Sign in to save your own tracks and collections. The Library is open to everyone.
        </Typography>
      );
    default:
      return undefined;
  }
}

/** Add collection, on My tracks and the Library, and Add tracks, outside the Library. */
function ViewActions({
  view,
  onOpen,
}: {
  view: CollectionsView;
  onOpen: (kind: "newCollection" | "addTracks") => void;
}) {
  const signedIn = useCollections((state) => state.status !== "signed-out");
  if (!signedIn) return null;
  const library = isLibraryView(view);
  return (
    <>
      {(view.kind === "mine" || library) && (
        <Button variant="outlined" startIcon={<Add />} onClick={() => onOpen("newCollection")}>
          Add collection
        </Button>
      )}
      {!library && (
        <Button variant="contained" startIcon={<Add />} onClick={() => onOpen("addTracks")}>
          Add tracks
        </Button>
      )}
    </>
  );
}

function ViewHeader({
  title,
  onBack,
  menu,
  search,
  onSearch,
  sort,
  onSort,
  actions,
}: {
  title: string[];
  onBack: () => void;
  menu: ReactNode;
  search: string;
  onSearch: (search: string) => void;
  sort: TrackSort | undefined;
  onSort: (sort: TrackSort) => void;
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
        borderBottom: 1,
        borderColor: "divider",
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
            >
              {title[0]}
            </Link>
          )}
          <Typography variant="h6" component="h2" noWrap>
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
      {sort && <SortButton sort={sort} onSort={onSort} />}
      {actions}
    </Box>
  );
}

const sortFields: [SortField | undefined, string][] = [
  [undefined, "Default order"],
  ["name", "Name"],
  ["kind", "Type"],
  ["fileType", "File type"],
  ["source", "Source"],
];

function SortButton({ sort, onSort }: { sort: TrackSort; onSort: (sort: TrackSort) => void }) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  return (
    <>
      <IconButton
        aria-label="Sort"
        title="Sort"
        onClick={(event) => setAnchor(event.currentTarget)}
      >
        <SortIcon />
      </IconButton>
      <Menu anchorEl={anchor} open={anchor !== null} onClose={() => setAnchor(null)}>
        <ListSubheader sx={{ lineHeight: 2 }}>Sort by</ListSubheader>
        {sortFields.map(([field, label]) => (
          <MenuItem key={label} onClick={() => onSort({ ...sort, field })}>
            <ListItemText>{label}</ListItemText>
            {sort.field === field && <Check fontSize="small" sx={{ ml: 2 }} />}
          </MenuItem>
        ))}
        <ListSubheader sx={{ lineHeight: 2 }}>Order</ListSubheader>
        {[false, true].map((descending) => (
          <MenuItem
            key={String(descending)}
            disabled={!sort.field}
            onClick={() => onSort({ ...sort, descending })}
          >
            <ListItemText>{descending ? "Descending (Z to A)" : "Ascending (A to Z)"}</ListItemText>
            {sort.field && sort.descending === descending && (
              <Check fontSize="small" sx={{ ml: 2 }} />
            )}
          </MenuItem>
        ))}
      </Menu>
    </>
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

/** What can be done with the selected tracks or collections at once. */
function SelectionBar({
  ids,
  groups,
  rows,
  collectionId,
  onNewCollection,
  onDelete,
  onClear,
}: {
  ids: string[];
  groups: CollectionRow[] | undefined;
  rows: TrackRow[] | undefined;
  collectionId: string | undefined;
  onNewCollection: (trackIds: string[]) => void;
  onDelete: (dialog: Dialog) => void;
  onClear: () => void;
}) {
  const open = useOpenSession();
  const addToSession = useCollections((state) => state.addToSession);
  const startSession = useCollections((state) => state.startSession);
  const removeFromCollection = useCollections((state) => state.removeFromCollection);
  const signedIn = useCollections((state) => state.status !== "signed-out");
  const [menu, setMenu] = useState<{ kind: "collection" | "session"; anchor: HTMLElement }>();
  const { trackIds, hasLibrary, deletion } = selectionTargets(ids, groups, rows);
  const noun = count(ids.length, groups ? "collection" : "track");
  return (
    <Box
      role="toolbar"
      aria-label="Selection"
      sx={{
        display: "flex",
        alignItems: "center",
        flexWrap: "wrap",
        gap: 1,
        mx: 2,
        mt: 1.5,
        px: 1.5,
        py: 1,
        borderRadius: 1,
        bgcolor: "action.selected",
      }}
    >
      <Typography variant="body2" sx={{ mr: 1 }}>
        {noun} selected
      </Typography>
      <Button
        size="small"
        variant="outlined"
        disabled={!open || trackIds.length === 0}
        onClick={() => open && void addToSession(open, trackIds)}
      >
        Add to current session
      </Button>
      <Button
        size="small"
        variant="outlined"
        disabled={!signedIn || trackIds.length === 0}
        onClick={(event) => setMenu({ kind: "session", anchor: event.currentTarget })}
      >
        Add to session
      </Button>
      <Button
        size="small"
        variant="outlined"
        disabled={!signedIn || trackIds.length === 0}
        onClick={() => void startSession("New session", trackIds)}
      >
        Start new session
      </Button>
      {!groups && (
        <>
          <Button
            size="small"
            variant="outlined"
            disabled={!signedIn}
            onClick={() => onNewCollection(trackIds)}
          >
            Create collection
          </Button>
          <Button
            size="small"
            variant="outlined"
            disabled={!signedIn}
            onClick={(event) => setMenu({ kind: "collection", anchor: event.currentTarget })}
          >
            Add to collection
          </Button>
        </>
      )}
      {collectionId && (
        <Button
          size="small"
          variant="outlined"
          onClick={() => void removeFromCollection(collectionId, trackIds)}
        >
          Remove from collection
        </Button>
      )}
      {signedIn && (
        <Button
          size="small"
          variant="outlined"
          color="error"
          disabled={!deletion}
          title={hasLibrary ? "Library tracks can't be deleted" : undefined}
          onClick={() => deletion && onDelete(deletion)}
        >
          Delete
        </Button>
      )}
      <Button size="small" onClick={onClear} sx={{ ml: "auto" }}>
        Clear
      </Button>
      <SessionMenu
        anchor={menu?.kind === "session" ? menu.anchor : null}
        trackIds={trackIds}
        onClose={() => setMenu(undefined)}
      />
      <CollectionMenu
        anchor={menu?.kind === "collection" ? menu.anchor : null}
        trackIds={trackIds}
        placement="below"
        onNewCollection={(newIds) => {
          setMenu(undefined);
          onNewCollection(newIds);
        }}
        onClose={() => setMenu(undefined)}
      />
    </Box>
  );
}

/** A table's column names between Select all and the rows' action menus. */
function SelectableHead({
  columns,
  count,
  selected,
  onToggleAll,
}: {
  columns: string[];
  count: number;
  selected: number;
  onToggleAll: (all: boolean) => void;
}) {
  return (
    <TableHead>
      <TableRow>
        <TableCell padding="checkbox">
          <Checkbox
            size="small"
            slotProps={{ input: { "aria-label": "Select all" } }}
            checked={count > 0 && selected === count}
            indeterminate={selected > 0 && selected < count}
            disabled={count === 0}
            onChange={(event) => onToggleAll(event.target.checked)}
          />
        </TableCell>
        {columns.map((column) => (
          <TableCell key={column}>{column}</TableCell>
        ))}
        <TableCell padding="checkbox" />
      </TableRow>
    </TableHead>
  );
}

function EmptyRow({ columns, text }: { columns: number; text: string }) {
  return (
    <TableRow>
      <TableCell colSpan={columns} sx={{ color: "text.secondary", borderBottom: 0, py: 3 }}>
        {text}
      </TableCell>
    </TableRow>
  );
}

function CollectionTable({
  rows,
  selected,
  onToggle,
  onToggleAll,
  onOpen,
  onRename,
  onDelete,
  empty,
}: {
  rows: CollectionRow[];
  selected: string[];
  onToggle: (id: string) => void;
  onToggleAll: (all: boolean) => void;
  onOpen: (row: CollectionRow) => void;
  onRename: (row: CollectionRow) => void;
  onDelete: (row: CollectionRow) => void;
  empty: string;
}) {
  const open = useOpenSession();
  const addToSession = useCollections((state) => state.addToSession);
  const [menu, setMenu] = useState<{ row: CollectionRow; anchor: HTMLElement }>();
  const close = () => setMenu(undefined);
  const chosen = new Set(selected);
  return (
    <Table size="small" aria-label="Collections">
      <SelectableHead
        columns={["Name", "Type", "Tracks", "Source"]}
        count={rows.length}
        selected={selected.length}
        onToggleAll={onToggleAll}
      />
      <TableBody>
        {rows.length === 0 && <EmptyRow columns={6} text={empty} />}
        {rows.map((row) => (
          <TableRow key={row.id} hover selected={chosen.has(row.id)}>
            <TableCell padding="checkbox">
              <Checkbox
                size="small"
                slotProps={{ input: { "aria-label": `Select ${row.name}` } }}
                checked={chosen.has(row.id)}
                onChange={() => onToggle(row.id)}
              />
            </TableCell>
            <TableCell>
              <Link
                component="button"
                underline="hover"
                color="inherit"
                onClick={() => onOpen(row)}
              >
                {row.name}
              </Link>
            </TableCell>
            <TableCell>Collection</TableCell>
            <TableCell>{row.trackIds.length}</TableCell>
            <TableCell>My tracks</TableCell>
            <TableCell padding="checkbox">
              <IconButton
                size="small"
                aria-label={`Actions for collection ${row.name}`}
                onClick={(event) => setMenu({ row, anchor: event.currentTarget })}
              >
                <MoreVert fontSize="small" />
              </IconButton>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
      <Menu anchorEl={menu?.anchor ?? null} open={menu !== undefined} onClose={close}>
        <MenuItem
          disabled={!open || !menu?.row.trackIds.length}
          onClick={() => {
            close();
            // oxlint-disable-next-line typescript/no-floating-promises -- Collections operations report failures in the notice and always resolve.
            if (open && menu) void addToSession(open, menu.row.trackIds);
          }}
        >
          Add to current session
        </MenuItem>
        {!menu?.row.ungrouped && [
          <MenuItem
            key="rename"
            onClick={() => {
              close();
              if (menu) onRename(menu.row);
            }}
          >
            Rename
          </MenuItem>,
          <MenuItem
            key="delete"
            sx={{ color: "error.main" }}
            onClick={() => {
              close();
              if (menu) onDelete(menu.row);
            }}
          >
            Delete collection
          </MenuItem>,
        ]}
      </Menu>
    </Table>
  );
}

function TrackTable({
  rows,
  selected,
  onToggle,
  onToggleAll,
  collectionId,
  onNewCollection,
  onDelete,
  empty,
}: {
  rows: TrackRow[];
  selected: string[];
  onToggle: (id: string) => void;
  onToggleAll: (all: boolean) => void;
  collectionId: string | undefined;
  onNewCollection: (trackIds: string[]) => void;
  onDelete: (trackIds: string[]) => void;
  empty: string;
}) {
  const signedIn = useCollections((state) => state.status !== "signed-out");
  const [menu, setMenu] = useState<{ row: TrackRow; anchor: HTMLElement }>();
  const chosen = new Set(selected);
  return (
    <Table size="small" aria-label="Tracks">
      <SelectableHead
        columns={["Name", "Type", "File type", "Source"]}
        count={rows.length}
        selected={selected.length}
        onToggleAll={onToggleAll}
      />
      <TableBody>
        {rows.length === 0 && <EmptyRow columns={6} text={empty} />}
        {rows.map((row) => (
          <TableRow key={row.id} hover selected={chosen.has(row.id)}>
            <TableCell padding="checkbox">
              <Checkbox
                size="small"
                slotProps={{ input: { "aria-label": `Select ${row.title}` } }}
                checked={chosen.has(row.id)}
                onChange={() => onToggle(row.id)}
              />
            </TableCell>
            <TableCell>{row.title}</TableCell>
            <TableCell>{row.kind}</TableCell>
            <TableCell>{row.fileType}</TableCell>
            <TableCell>{row.library ? "Library" : "My tracks"}</TableCell>
            <TableCell padding="checkbox">
              <IconButton
                size="small"
                aria-label={`Actions for track ${row.title}`}
                onClick={(event) => setMenu({ row, anchor: event.currentTarget })}
              >
                <MoreVert fontSize="small" />
              </IconButton>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
      {menu && (
        <TrackMenu
          anchor={menu.anchor}
          trackIds={[menu.row.id]}
          collectionId={collectionId}
          deletable={signedIn && !menu.row.library}
          onNewCollection={onNewCollection}
          onDelete={onDelete}
          onClose={() => setMenu(undefined)}
        />
      )}
    </Table>
  );
}

function ContentDialogs({
  dialog,
  onClose,
  addTracks,
  onDeleted,
}: {
  dialog: Dialog | undefined;
  onClose: () => void;
  addTracks: AddTracks;
  onDeleted: () => void;
}) {
  const createCollection = useCollections((state) => state.createCollection);
  const renameCollection = useCollections((state) => state.renameCollection);
  const deleteCollection = useCollections((state) => state.deleteCollection);
  const deleteTracks = useCollections((state) => state.deleteTracks);
  const newFromTracks = dialog?.kind === "newCollection" ? dialog.trackIds : undefined;
  return (
    <>
      <CollectionNameDialog
        open={dialog?.kind === "newCollection"}
        title="New collection"
        text={
          newFromTracks?.length
            ? `Group the ${newFromTracks.length === 1 ? "track" : `${newFromTracks.length} tracks`} you selected so you can add them together.`
            : "Name your collection. To add tracks, select them or open their ⋮ menu and choose Add to collection."
        }
        confirmLabel="Create collection"
        onConfirm={async (name) => (await createCollection(name, newFromTracks)) !== undefined}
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
        text="The collection is removed. Its tracks are not deleted."
        confirmLabel="Delete collection"
        onConfirm={() => {
          // oxlint-disable-next-line typescript/no-floating-promises -- Collections operations report failures in the notice and always resolve.
          if (dialog?.kind === "deleteCollection") void deleteCollection(dialog.id);
          onDeleted();
        }}
        onClose={onClose}
      />
      <ConfirmDeleteDialog
        open={dialog?.kind === "deleteTracks"}
        title={`Delete ${dialog?.kind === "deleteTracks" ? dialog.label : "tracks"}?`}
        text={
          dialog?.kind === "deleteTracks" && dialog.ids.length > 1
            ? "Selected tracks are removed from your tracks, and from every session and collection that uses them."
            : "This removes the track from your tracks, and from every session and collection that uses it."
        }
        confirmLabel="Delete"
        onConfirm={() => {
          // oxlint-disable-next-line typescript/no-floating-promises -- Collections operations report failures in the notice and always resolve.
          if (dialog?.kind === "deleteTracks") void deleteTracks(dialog.ids);
          onDeleted();
        }}
        onClose={onClose}
      />
      <AddTracksDialog add={addTracks} open={dialog?.kind === "addTracks"} onClose={onClose} />
    </>
  );
}
