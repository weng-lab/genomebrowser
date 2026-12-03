"use client";

// TEMPORARY: the design has no quick way to add tracks beside the browser yet. This panel lists
// the user's collections and the Library so tracks can be tried out until one is designed.

import AddCircleOutline from "@mui/icons-material/AddCircleOutline";
import CheckCircle from "@mui/icons-material/CheckCircle";
import ExpandLess from "@mui/icons-material/ExpandLess";
import ExpandMore from "@mui/icons-material/ExpandMore";
import PlaylistAdd from "@mui/icons-material/PlaylistAdd";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Collapse from "@mui/material/Collapse";
import IconButton from "@mui/material/IconButton";
import List from "@mui/material/List";
import ListItem from "@mui/material/ListItem";
import ListItemButton from "@mui/material/ListItemButton";
import ListItemText from "@mui/material/ListItemText";
import ListSubheader from "@mui/material/ListSubheader";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import NextLink from "next/link";
import { useEffect, useState } from "react";
import { useStore } from "zustand";
import type { SessionStores } from "../../browser/regions/regionGroups";
import { useSession } from "../../sessions/SessionProvider";
import { libraryCollections } from "../library";
import { useCollections } from "../useCollections";
import { arrangeTracks, collectionRows, trackRows, type TrackRow } from "../views";

/**
 * Adds tracks to the open session from the user's collections and the Library: one at a time,
 * or a whole collection at once. A track the session has shows a check, which removes it.
 */
export function TrackPickerPanel() {
  const stores = useSession((session) => session.active?.stores);
  const status = useCollections((state) => state.status);
  const load = useCollections((state) => state.load);
  const [search, setSearch] = useState("");
  useEffect(() => void load(), [load]);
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
        {!stores && (
          <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
            Open a session to add tracks to it.
          </Typography>
        )}
        {status === "unavailable" && (
          <Typography variant="body2" color="error" sx={{ mt: 1 }}>
            Couldn’t load your tracks.
          </Typography>
        )}
      </Box>
      <Box sx={{ flexGrow: 1, minHeight: 0, overflow: "auto" }}>
        <Groups stores={stores} search={search} />
      </Box>
      <Box sx={{ p: 1.5, borderTop: 1, borderColor: "divider" }}>
        <Button component={NextLink} href="/collections" size="small" startIcon={<PlaylistAdd />}>
          Manage tracks and collections
        </Button>
      </Box>
    </Box>
  );
}

type Group = { id: string; name: string; rows: TrackRow[] };

function Groups({ stores, search }: { stores: SessionStores | undefined; search: string }) {
  const assembly = useCollections((state) => state.assembly);
  const status = useCollections((state) => state.status);
  const tracks = useCollections((state) => state.tracks);
  const collections = useCollections((state) => state.collections);
  const arrange = (ids: readonly string[]) =>
    arrangeTracks(trackRows(ids, tracks), search, { field: undefined, descending: false });
  const mine: Group[] = collectionRows(tracks, collections).map(({ id, name, trackIds }) => ({
    id,
    name,
    rows: arrange(trackIds),
  }));
  const library: Group[] = libraryCollections(assembly).map(({ id, name, trackIds }) => ({
    id: `library:${id}`,
    name,
    rows: arrange(trackIds),
  }));
  const searching = search.trim() !== "";
  // A search leaves out the groups it finds nothing in, and opens the rest.
  const visible = (groups: Group[]) =>
    searching ? groups.filter(({ rows }) => rows.length > 0) : groups;
  return (
    <>
      {status !== "signed-out" && (
        <GroupList title="My tracks" groups={visible(mine)} stores={stores} expandAll={searching} />
      )}
      <GroupList title="Library" groups={visible(library)} stores={stores} expandAll={searching} />
    </>
  );
}

function GroupList({
  title,
  groups,
  stores,
  expandAll,
}: {
  title: string;
  groups: Group[];
  stores: SessionStores | undefined;
  expandAll: boolean;
}) {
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
          <ListItemText secondary="Nothing matches." />
        </ListItem>
      )}
      {groups.map((group) => (
        <GroupItem key={group.id} group={group} stores={stores} expanded={expandAll} />
      ))}
    </List>
  );
}

function GroupItem({
  group,
  stores,
  expanded,
}: {
  group: Group;
  stores: SessionStores | undefined;
  expanded: boolean;
}) {
  const [open, setOpen] = useState(false);
  const shown = open || expanded;
  const session = useSession((state) => state.active);
  const addToSession = useCollections((state) => state.addToSession);
  const ids = group.rows.map(({ id }) => id);
  return (
    <>
      <ListItem
        disablePadding
        secondaryAction={
          <IconButton
            edge="end"
            size="small"
            aria-label={`Add ${group.name} to the session`}
            title={`Add ${group.name} to the session`}
            disabled={!session || ids.length === 0}
            onClick={() => session && void addToSession(session, ids)}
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
            stores ? (
              <TrackItem key={row.id} row={row} stores={stores} />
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

function TrackItem({ row, stores }: { row: TrackRow; stores: SessionStores }) {
  const inSession = useStore(stores.useTrackStore, (state) => state.order.includes(row.id));
  const session = useSession((state) => state.active);
  const addToSession = useCollections((state) => state.addToSession);
  const label = inSession
    ? `Remove ${row.title} from the session`
    : `Add ${row.title} to the session`;
  return (
    <ListItem
      sx={{ pl: 5 }}
      secondaryAction={
        <IconButton
          edge="end"
          size="small"
          aria-label={label}
          title={label}
          color={inSession ? "primary" : "default"}
          onClick={() => {
            if (inSession) stores.useTrackStore.getState().removeTrack(row.id);
            // oxlint-disable-next-line typescript/no-floating-promises -- Collections operations report failures in the notice and always resolve.
            else if (session) void addToSession(session, [row.id]);
          }}
        >
          {inSession ? <CheckCircle fontSize="small" /> : <AddCircleOutline fontSize="small" />}
        </IconButton>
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
