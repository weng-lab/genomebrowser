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
import Button from "@mui/material/Button";
import Collapse from "@mui/material/Collapse";
import IconButton from "@mui/material/IconButton";
import List from "@mui/material/List";
import ListItem from "@mui/material/ListItem";
import ListItemButton from "@mui/material/ListItemButton";
import ListItemText from "@mui/material/ListItemText";
import ListSubheader from "@mui/material/ListSubheader";
import Snackbar from "@mui/material/Snackbar";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import type { TrackStoreInstance } from "@weng-lab/genomebrowser";
import NextLink from "next/link";
import { useEffect, useState } from "react";
import { useStore } from "zustand";
import { useCollections } from "../CollectionsProvider";
import { libraryCollections, libraryTracks } from "../library";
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
  const [search, setSearch] = useState("");
  const [message, setMessage] = useState<{ key: string; text: string }>();
  const [saving, setSaving] = useState(false);
  useEffect(() => void load(), [load]);
  const add = (rows: readonly TrackRow[], library: boolean) => {
    if (!trackStore) return;
    const outcome = loadTracks(
      trackStore,
      rows.map(({ entry }) => ({ entry, library })),
    );
    setMessage({ key: crypto.randomUUID(), text: loadMessage(outcome) });
  };
  return (
    <Box sx={{ display: "flex", flexDirection: "column", flexGrow: 1, minHeight: 0 }}>
      <Box sx={{ px: 1.5, pt: 1.5, pb: 1 }}>
        <TextField
          size="small"
          fullWidth
          placeholder="Search tracks"
          aria-label="Search tracks"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        {!trackStore && (
          <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
            Open a session to add tracks to it.
          </Typography>
        )}
        {status === "unavailable" && (
          <Typography variant="body2" color="error" sx={{ mt: 1 }}>
            Couldn’t load your collections.
          </Typography>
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
      <Snackbar
        key={message?.key}
        open={message !== undefined}
        message={message?.text}
        autoHideDuration={4000}
        onClose={(_, reason) => {
          // The next add's click lands outside the message, and must not close the new one.
          if (reason !== "clickaway") setMessage(undefined);
        }}
        anchorOrigin={{ vertical: "bottom", horizontal: "left" }}
        slotProps={{ content: { role: "status" } }}
      />
    </Box>
  );
}

type Group = { id: string; name: string; rows: TrackRow[]; library: boolean };

function Groups({
  trackStore,
  search,
  onAdd,
}: {
  trackStore: TrackStoreInstance | undefined;
  search: string;
  onAdd: (rows: readonly TrackRow[], library: boolean) => void;
}) {
  const assembly = useCollections((state) => state.assembly);
  const status = useCollections((state) => state.status);
  const collections = useCollections((state) => state.collections);
  const mine: Group[] = collections.map(({ id, name, tracks }) => ({
    id,
    name,
    rows: searchTracks(tracks.map(collectionTrackRow), search),
    library: false,
  }));
  const tracks = new Map(libraryTracks(assembly).map((track) => [track.id, track]));
  const library: Group[] = libraryCollections(assembly).map(({ id, name, trackIds }) => ({
    id: `library:${id}`,
    name,
    rows: searchTracks(
      trackIds.map((trackId) => libraryTrackRow(tracks.get(trackId)!)),
      search,
    ),
    library: true,
  }));
  const searching = search.trim() !== "";
  // A search leaves out the groups it finds nothing in, and opens the rest.
  const visible = (groups: Group[]) =>
    searching ? groups.filter(({ rows }) => rows.length > 0) : groups;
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
      <GroupList title="Library" groups={visible(library)} empty="Nothing matches." {...props} />
    </>
  );
}

type GroupProps = {
  trackStore: TrackStoreInstance | undefined;
  expandAll: boolean;
  onAdd: (rows: readonly TrackRow[], library: boolean) => void;
};

function GroupList({
  title,
  groups,
  empty,
  ...props
}: GroupProps & { title: string; groups: Group[]; empty: string }) {
  return (
    <List
      dense
      subheader={
        <ListSubheader disableSticky sx={{ lineHeight: 2.5 }}>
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
  return (
    <>
      <ListItem
        disablePadding
        secondaryAction={
          <IconButton
            edge="end"
            size="small"
            aria-label={label}
            title={label}
            disabled={!trackStore || group.rows.length === 0}
            onClick={() => onAdd(group.rows, group.library)}
          >
            <PlaylistAdd fontSize="small" />
          </IconButton>
        }
      >
        <ListItemButton onClick={() => setOpen(!open)} aria-expanded={shown}>
          {shown ? (
            <ExpandLess fontSize="small" sx={{ mr: 0.5 }} />
          ) : (
            <ExpandMore fontSize="small" sx={{ mr: 0.5 }} />
          )}
          <ListItemText
            primary={group.name}
            secondary={`${group.rows.length} ${group.rows.length === 1 ? "track" : "tracks"}`}
            slotProps={{ primary: { noWrap: true } }}
          />
        </ListItemButton>
      </ListItem>
      <Collapse in={shown} unmountOnExit>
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
            aria-label={`Add ${row.title} to the session`}
            title={`Add ${row.title} to the session`}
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
