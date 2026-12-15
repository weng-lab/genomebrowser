"use client";

// TEMPORARY: the design has no quick way to add tracks beside the browser yet. This panel lists
// the user's collections and the Library so tracks can be tried out until one is designed.

import AddCircleOutline from "@mui/icons-material/AddCircleOutline";
import CheckCircle from "@mui/icons-material/CheckCircle";
import ExpandLess from "@mui/icons-material/ExpandLess";
import ExpandMore from "@mui/icons-material/ExpandMore";
import PlaylistAdd from "@mui/icons-material/PlaylistAdd";
import SaveAlt from "@mui/icons-material/SaveAlt";
import Box from "@mui/material/Box";
import Collapse from "@mui/material/Collapse";
import LinearProgress from "@mui/material/LinearProgress";
import List from "@mui/material/List";
import ListItem from "@mui/material/ListItem";
import ListItemButton from "@mui/material/ListItemButton";
import ListItemText from "@mui/material/ListItemText";
import ListSubheader from "@mui/material/ListSubheader";
import type { TrackStoreInstance } from "@weng-lab/genomebrowser";
import NextLink from "next/link";
import { useEffect, useState } from "react";
import { useStore } from "zustand";
import { Button } from "../../../shared/ui/Button";
import { IconButton } from "../../../shared/ui/IconButton";
import { SearchField } from "../../../shared/ui/SearchField";
import { StatusMessage } from "../../../shared/ui/StatusMessage";
import { useCollections } from "../CollectionsProvider";
import type { LibraryLoad } from "../collectionsStore";
import { libraryGroups } from "../library";
import {
  collectionTrackRow,
  libraryTrackRow,
  searchTracks,
  trackFile,
  type TrackRow,
} from "../views";
import { loadMessage, loadTracks } from "../loadTracks";
import { SaveSessionTracksDialog } from "./SaveSessionTracksDialog";

/**
 * Adds tracks to the open session from the user's collections and the Library: one at a time,
 * or a whole collection at once. A track whose file the session shows has a check. The session's
 * tracks can also be saved to a collection. `trackStore` is the open session's, or undefined
 * when none is open; the app passes it in, as collections don't depend on sessions.
 */
export function CollectionTracksPanel({
  trackStore,
}: {
  trackStore: TrackStoreInstance | undefined;
}) {
  const status = useCollections((state) => state.status);
  const load = useCollections((state) => state.load);
  const announce = useCollections((state) => state.announce);
  const [search, setSearch] = useState("");
  const [saving, setSaving] = useState(false);
  useEffect(() => void load(), [load]);
  const add: AddTracks = (rows, library, trackSet) => {
    if (!trackStore) return;
    const outcome = loadTracks(
      trackStore,
      rows.map(({ entry }) => ({ entry, library })),
      trackSet,
    );
    // The page's collections notice shows it, so it never stacks with an Undo offer.
    // oxlint-disable-next-line typescript/no-floating-promises -- Collections operations report failures in the notice and always resolve.
    void announce(loadMessage(outcome), outcome.ok ? "info" : "error");
  };
  return (
    <Box sx={{ display: "flex", flexDirection: "column", flexGrow: 1, minHeight: 0 }}>
      <Box sx={{ px: 1.5, pt: 1.5, pb: 1 }}>
        <SearchField placeholder="Search tracks" value={search} onChange={setSearch} />
        {!trackStore && (
          <StatusMessage message="Open a session to add tracks to it." sx={{ mt: 1 }} />
        )}
        {status === "unavailable" && (
          <StatusMessage message="Couldn’t load your collections." tone="error" sx={{ mt: 1 }} />
        )}
      </Box>
      <Box sx={{ flexGrow: 1, minHeight: 0, overflow: "auto" }}>
        <Groups trackStore={trackStore} search={search} onAdd={add} />
      </Box>
      <Box
        sx={{
          display: "flex",
          flexWrap: "wrap",
          gap: 1,
          p: 1.5,
          borderTop: 1,
          borderColor: "divider",
        }}
      >
        <Button
          size="small"
          startIcon={<SaveAlt />}
          disabled={!trackStore || status === "signed-out"}
          onClick={() => setSaving(true)}
        >
          Save session tracks
        </Button>
        <Button component={NextLink} href="/collections" size="small" startIcon={<PlaylistAdd />}>
          Manage collections
        </Button>
      </Box>
      {trackStore && (
        <SaveSessionTracksDialog
          open={saving}
          trackStore={trackStore}
          onClose={() => setSaving(false)}
        />
      )}
    </Box>
  );
}

type AddTracks = (
  rows: readonly TrackRow[],
  library: boolean,
  trackSet?: { id: string; title: string },
) => void;

/**
 * A collection as the panel lists it. A Library collection's tracks load when it is opened,
 * added, or searched, so until then it has only its track count.
 */
type Group = {
  id: string;
  name: string;
  /** How many tracks it holds. */
  count: number;
  /** Its tracks that match the search, once loaded. */
  rows: TrackRow[] | undefined;
  /** How loading a Library collection's tracks went, if it was asked for. */
  status?: LibraryLoad["status"];
  library: boolean;
  trackSetId?: string;
  /** Load a Library collection's tracks, resolving undefined if they couldn't load. */
  load?: () => Promise<TrackRow[] | undefined>;
};

function Groups({
  trackStore,
  search,
  onAdd,
}: {
  trackStore: TrackStoreInstance | undefined;
  search: string;
  onAdd: AddTracks;
}) {
  const assembly = useCollections((state) => state.assembly);
  const status = useCollections((state) => state.status);
  const collections = useCollections((state) => state.collections);
  const library = useCollections((state) => state.library);
  const loadLibrary = useCollections((state) => state.loadLibrary);
  const searching = search.trim() !== "";
  // A search looks through every Library track, so it loads them all.
  useEffect(() => {
    // oxlint-disable-next-line typescript/no-floating-promises -- Library loads report failures in `library` and always resolve.
    if (searching) void loadLibrary();
  }, [searching, loadLibrary]);
  const mine: Group[] = collections.map(({ id, name, tracks }) => ({
    id,
    name,
    count: tracks.length,
    rows: searchTracks(tracks.map(collectionTrackRow), search),
    library: false,
  }));
  const shelves = libraryGroups(assembly).map((group) => ({
    ...group,
    collections: group.collections.map(({ id, name, trackCount, trackSetId }): Group => {
      const loaded = library[id];
      const query =
        trackSetId && name.toLowerCase().includes(search.trim().toLowerCase()) ? "" : search;
      return {
        id: `library:${id}`,
        name,
        count: trackCount,
        rows:
          loaded?.status === "ready"
            ? searchTracks(loaded.tracks.map(libraryTrackRow), query)
            : undefined,
        status: loaded?.status,
        library: true,
        trackSetId,
        load: async () => (await loadLibrary([id]))?.map(libraryTrackRow),
      };
    }),
  }));
  // A search leaves out the collections it finds nothing in, and opens the rest. One that
  // couldn't load stays, to try again.
  const visible = (groups: Group[]) =>
    searching
      ? groups.filter(({ rows, status }) => (rows?.length ?? 0) > 0 || status === "failed")
      : groups;
  const shownShelves = shelves
    .map((shelf) => ({ ...shelf, collections: visible(shelf.collections) }))
    .filter(({ collections: shown }) => shown.length > 0);
  const searchingLibrary =
    searching && Object.values(library).some(({ status: load }) => load === "loading");
  const props = { trackStore, expandAll: searching, onAdd };
  return (
    <>
      {status !== "signed-out" && (
        <GroupList
          title="My collections"
          groups={visible(mine)}
          empty={searching ? "Nothing matches." : "No collections yet."}
          {...props}
        />
      )}
      <ListSubheader component="div" disableSticky sx={{ lineHeight: 2.5 }}>
        Library
      </ListSubheader>
      {searchingLibrary && <LinearProgress aria-label="Searching the Library" sx={{ mx: 2 }} />}
      {shownShelves.length === 0 && !searchingLibrary && (
        <StatusMessage
          message={searching ? "Nothing matches." : "No collections yet."}
          sx={{ px: 2, py: 1 }}
        />
      )}
      {shownShelves.map((shelf) => (
        <GroupList
          key={shelf.id}
          title={shelf.name}
          nested
          groups={shelf.collections}
          empty=""
          {...props}
        />
      ))}
    </>
  );
}

type GroupProps = {
  trackStore: TrackStoreInstance | undefined;
  expandAll: boolean;
  onAdd: AddTracks;
};

function GroupList({
  title,
  nested = false,
  groups,
  empty,
  ...props
}: GroupProps & { title: string; nested?: boolean; groups: Group[]; empty: string }) {
  return (
    <List
      dense
      subheader={
        <ListSubheader
          disableSticky
          sx={
            nested
              ? { lineHeight: 2, pl: 3, typography: "caption", color: "text.secondary" }
              : { lineHeight: 2.5 }
          }
        >
          {title}
        </ListSubheader>
      }
    >
      {groups.length === 0 && (
        <ListItem>
          <ListItemText secondary={empty} />
        </ListItem>
      )}
      {groups.map((group) => (
        <GroupItem key={group.id} group={group} {...props} />
      ))}
    </List>
  );
}

function GroupItem({ group, trackStore, expandAll, onAdd }: GroupProps & { group: Group }) {
  const [open, setOpen] = useState(false);
  const shown = open || expandAll;
  const label = `Add ${group.name} to the session`;
  const count = group.trackSetId ? group.count : (group.rows?.length ?? group.count);
  const addAll = async () => {
    if (group.trackSetId) {
      // Adding a track set uses the whole collection, even when search hides some members.
      const rows = await group.load?.();
      if (rows?.length) onAdd(rows, group.library, { id: group.trackSetId, title: group.name });
      return;
    }

    const rows = group.rows ?? (await group.load?.()) ?? [];
    if (rows.length > 0) onAdd(rows, group.library);
  };
  return (
    <>
      <ListItem
        disablePadding
        secondaryAction={
          <IconButton
            edge="end"
            size="small"
            label={label}
            disabled={!trackStore || group.status === "loading" || count === 0}
            onClick={() => void addAll()}
          >
            <PlaylistAdd fontSize="small" />
          </IconButton>
        }
      >
        <ListItemButton
          onClick={() => {
            // oxlint-disable-next-line typescript/no-floating-promises -- Library loads report failures in `library` and always resolve.
            if (!open) void group.load?.();
            setOpen(!open);
          }}
          aria-expanded={shown}
        >
          {shown ? (
            <ExpandLess fontSize="small" sx={{ mr: 0.5 }} />
          ) : (
            <ExpandMore fontSize="small" sx={{ mr: 0.5 }} />
          )}
          <ListItemText
            primary={group.name}
            secondary={
              group.status === "failed"
                ? "Couldn’t load its tracks"
                : `${count} ${count === 1 ? "track" : "tracks"}`
            }
            slotProps={{ primary: { noWrap: true } }}
          />
        </ListItemButton>
      </ListItem>
      <Collapse in={shown} unmountOnExit>
        {group.rows ? (
          <List dense disablePadding>
            {group.rows.map((row) =>
              trackStore ? (
                <TrackItem
                  key={row.id}
                  row={row}
                  trackStore={trackStore}
                  onAdd={() => onAdd([row], group.library)}
                />
              ) : (
                <ListItem key={row.id} sx={{ pl: 5 }}>
                  <ListItemText primary={row.title} secondary={row.kind} />
                </ListItem>
              ),
            )}
          </List>
        ) : group.status === "failed" ? (
          <StatusMessage
            message="Couldn’t load these tracks."
            action={
              <Button size="small" onClick={() => void group.load?.()}>
                Try again
              </Button>
            }
            sx={{ pl: 5, pr: 2, py: 0.5 }}
          />
        ) : (
          <LinearProgress aria-label={`Loading ${group.name}`} sx={{ ml: 5, mr: 2, my: 1 }} />
        )}
      </Collapse>
    </>
  );
}

function TrackItem({
  row,
  trackStore,
  onAdd,
}: {
  row: TrackRow;
  trackStore: TrackStoreInstance;
  onAdd: () => void;
}) {
  const file = trackFile(row.entry);
  const loaded = useStore(
    trackStore,
    (state) => file !== undefined && state.tracks.some((track) => trackFile(track) === file),
  );
  return (
    <ListItem
      sx={{ pl: 5 }}
      secondaryAction={
        loaded ? (
          <CheckCircle
            fontSize="small"
            color="primary"
            role="img"
            aria-label={`${row.title} is loaded`}
            titleAccess={`${row.title} is loaded`}
            sx={{ mr: 0.5 }}
          />
        ) : (
          <IconButton
            edge="end"
            size="small"
            label={`Add ${row.title} to the session`}
            onClick={onAdd}
          >
            <AddCircleOutline fontSize="small" />
          </IconButton>
        )
      }
    >
      <ListItemText
        primary={row.title}
        secondary={row.kind}
        slotProps={{ primary: { noWrap: true, title: row.title } }}
      />
    </ListItem>
  );
}
