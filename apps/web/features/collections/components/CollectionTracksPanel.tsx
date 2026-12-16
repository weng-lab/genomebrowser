"use client";

// TEMPORARY: the design has no quick way to add tracks beside the browser yet. This panel lists
// the user's collections and the Library so tracks can be tried out until one is designed.

import AddCircleOutline from "@mui/icons-material/AddCircleOutline";
import ArrowOutward from "@mui/icons-material/ArrowOutward";
import CheckCircle from "@mui/icons-material/CheckCircle";
import ChevronRight from "@mui/icons-material/ChevronRight";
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
import NextLink from "next/link";
import { useEffect, useState } from "react";
import { Button } from "../../../shared/ui/Button";
import { IconButton } from "../../../shared/ui/IconButton";
import { SearchField } from "../../../shared/ui/SearchField";
import { StatusMessage } from "../../../shared/ui/StatusMessage";
import { maxSessionTracks } from "../../browser/limits";
import { useCollections } from "../CollectionsProvider";
import type { LibraryLoad } from "../collectionsStore";
import { libraryCollections, libraryGroups } from "../library";
import { viewPath } from "../routes";
import { addLabel, asksBeforeRemoving, useSessionTracks } from "../sessionTracks";
import type { OpenSession, RemovePlan, SessionTracks } from "../sessionTracks";
import { collectionTrackRow, libraryTrackRow, markInSession, searchTracks } from "../views";
import type { TrackRow } from "../views";
import { RemoveFromSessionDialog } from "./RemoveFromSessionDialog";
import { SaveSessionTracksDialog } from "./SaveSessionTracksDialog";

/**
 * Adds tracks to the open session from the user's collections and the Library: one at a time,
 * or a whole collection at once. A track whose file the session shows has a check, which removes
 * it, as on the Collections page, whose session actions and Undo this shares. Every
 * collection, and every Library group, opens here and links to its place on the Collections
 * page. A Library collection bigger than a session lists its tracks only there, where they can be
 * searched and filtered. The session's tracks can also be saved to a collection. `session` is the
 * open one, or undefined when none is open; the app passes it in, as collections don't depend on
 * sessions.
 */
export function CollectionTracksPanel({ session }: { session: OpenSession | undefined }) {
  const status = useCollections((state) => state.status);
  const load = useCollections((state) => state.load);
  const [search, setSearch] = useState("");
  const [saving, setSaving] = useState(false);
  useEffect(() => void load(), [load]);
  return (
    <Box sx={{ display: "flex", flexDirection: "column", flexGrow: 1, minHeight: 0 }}>
      <Box sx={{ px: 1.5, pt: 1.5, pb: 1 }}>
        <SearchField placeholder="Search tracks" value={search} onChange={setSearch} />
        {!session && <StatusMessage message="Open a session to add tracks to it." sx={{ mt: 1 }} />}
        {status === "unavailable" && (
          <StatusMessage message="Couldn’t load your collections." tone="error" sx={{ mt: 1 }} />
        )}
      </Box>
      <Box sx={{ flexGrow: 1, minHeight: 0, overflow: "auto" }}>
        <Sections session={session} search={search} />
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
          disabled={!session || status === "signed-out"}
          onClick={() => setSaving(true)}
        >
          Save session tracks
        </Button>
        <Button component={NextLink} href="/collections" size="small" startIcon={<PlaylistAdd />}>
          Manage collections
        </Button>
      </Box>
      {session && (
        <SaveSessionTracksDialog
          open={saving}
          trackStore={session.trackStore}
          onClose={() => setSaving(false)}
        />
      )}
    </Box>
  );
}

/**
 * A collection as the panel lists it. A Library collection's tracks load when it is opened or
 * searched, so until then it has only its track count.
 */
type PanelCollection = {
  id: string;
  name: string;
  description?: string;
  /** How many tracks it holds. */
  count: number;
  /** Its tracks that match the search, once loaded. */
  rows: TrackRow[] | undefined;
  /** How loading a Library collection's tracks went, if it was asked for. */
  status?: LibraryLoad["status"];
  /** The open session, to add its tracks to: a Library collection's keep their data source fixed. */
  session: SessionTracks | undefined;
  /** Whether the panel lists its tracks, or only the Collections page does. */
  listed: boolean;
  /** Load a Library collection's tracks. */
  load?: () => void;
  /** Its place on the Collections page. */
  href: string;
};

/** A Library group as the panel lists it, with the collections it shows. */
type Shelf = { id: string; name: string; href: string; collections: PanelCollection[] };

/**
 * Whether the panel lists a Library collection's tracks. One with more tracks than a session
 * holds couldn't be added whole, and is too long to scroll, so only the Collections page does.
 */
const fitsSession = ({ trackCount }: { trackCount: number }) => trackCount <= maxSessionTracks;

const counted = (n: number, noun: string) => `${n} ${noun}${n === 1 ? "" : "s"}`;

/**
 * Removing tracks from the session as the Collections page does, asking first when the session
 * shows one of their files in several tracks. `question` is what to pass the question's dialog.
 */
function useRemoveFromSession(session: OpenSession | undefined, tracks: SessionTracks | undefined) {
  const [asking, setAsking] = useState<
    RemovePlan & { rows: readonly TrackRow[]; signal: AbortSignal }
  >();
  // A question stands only for the session it was asked about, while it is open and no agent
  // has control of it, so confirming never removes tracks from another. It counts the session's
  // tracks as they are now, which is what confirming removes, and stands only while the session
  // still shows one of the files in several tracks.
  const live =
    asking && asking.signal === session?.signal && !asking.signal.aborted && !tracks?.locked
      ? tracks?.planRemove(asking.rows)
      : undefined;
  const standing = live && asksBeforeRemoving(live) ? asking : undefined;
  const remove = (rows: readonly TrackRow[]) => {
    const plan = tracks?.planRemove(rows);
    if (!session || !plan || plan.tracks === 0) {
      return;
    }
    if (asksBeforeRemoving(plan)) {
      setAsking({ ...plan, rows, signal: session.signal });
    } else {
      tracks?.remove(rows);
    }
  };
  const question = {
    open: standing !== undefined,
    // The plan it was asked with is kept while the dialog closes.
    plan: (standing && live) ?? asking,
    onConfirm: () => {
      if (standing) {
        tracks?.remove(standing.rows);
      }
    },
    onClose: () => setAsking(undefined),
  };
  return { remove, question };
}

function Sections({ session, search }: { session: OpenSession | undefined; search: string }) {
  const assembly = useCollections((state) => state.assembly);
  const status = useCollections((state) => state.status);
  const collections = useCollections((state) => state.collections);
  const library = useCollections((state) => state.library);
  const loadLibrary = useCollections((state) => state.loadLibrary);
  const searching = search.trim() !== "";
  // The browser beside the panel shows what's added, so an add offers Undo but no Open.
  const own = useSessionTracks(session, false, { offerOpen: false });
  const shared = useSessionTracks(session, true, { offerOpen: false });
  const { remove, question } = useRemoveFromSession(session, own);
  // A search looks through the tracks of the Library collections listed here, so it loads them.
  useEffect(() => {
    if (!searching) {
      return;
    }
    const ids = libraryCollections(assembly)
      .filter(fitsSession)
      .map(({ id }) => id);
    // oxlint-disable-next-line typescript/no-floating-promises -- Library loads report failures in `library` and always resolve.
    void loadLibrary(ids);
  }, [searching, assembly, loadLibrary]);
  const mine: PanelCollection[] = collections.map(({ id, name, tracks }) => ({
    id,
    name,
    count: tracks.length,
    rows: markInSession(searchTracks(tracks.map(collectionTrackRow), search), own?.files),
    session: own,
    listed: true,
    href: viewPath({ kind: "collection", id }),
  }));
  const shelves: Shelf[] = libraryGroups(assembly).map((group) => ({
    id: group.id,
    name: group.name,
    href: viewPath({ kind: "libraryGroup", id: group.id }),
    collections: group.collections.map((collection) => {
      const { id, name, description, trackCount } = collection;
      const listed = fitsSession(collection);
      const loaded = listed ? library[id] : undefined;
      return {
        id: `library:${id}`,
        name,
        description,
        count: trackCount,
        rows:
          loaded?.status === "ready"
            ? markInSession(searchTracks(loaded.tracks.map(libraryTrackRow), search), shared?.files)
            : undefined,
        status: loaded?.status,
        session: shared,
        listed,
        // Library loads report failures in `library` and always resolve.
        load: () => void loadLibrary([id]),
        href: viewPath({ kind: "libraryCollection", id }),
      };
    }),
  }));
  // A search leaves out the collections it finds nothing in, and opens the rest. One that
  // couldn't load stays, to try again. One whose tracks only the Collections page lists is
  // searched by name.
  const query = search.trim().toLowerCase();
  const visible = (shown: PanelCollection[]) =>
    searching
      ? shown.filter(({ name, rows, status: load, listed }) =>
          listed
            ? (rows?.length ?? 0) > 0 || load === "failed"
            : name.toLowerCase().includes(query),
        )
      : shown;
  const shownMine = visible(mine);
  const shownShelves = shelves
    .map((shelf) => ({ ...shelf, collections: visible(shelf.collections) }))
    .filter(({ collections: shown }) => shown.length > 0);
  const searchingLibrary =
    searching && Object.values(library).some(({ status: load }) => load === "loading");
  const props = { searching, onRemove: remove };
  return (
    <>
      {status !== "signed-out" && (
        <List dense subheader={<SectionHeader title="My collections" />}>
          {shownMine.length === 0 && (
            <ListItem>
              <ListItemText secondary={searching ? "Nothing matches." : "No collections yet."} />
            </ListItem>
          )}
          {shownMine.map((collection) => (
            <CollectionItem key={collection.id} collection={collection} depth={0} {...props} />
          ))}
        </List>
      )}
      <SectionHeader title="Library" />
      {searchingLibrary && <LinearProgress aria-label="Searching the Library" sx={{ mx: 2 }} />}
      {shownShelves.length === 0 && !searchingLibrary && (
        <StatusMessage
          message={searching ? "Nothing matches." : "No collections yet."}
          sx={{ px: 2, py: 1 }}
        />
      )}
      <List dense disablePadding>
        {shownShelves.map((shelf) => (
          <ShelfItem key={shelf.id} shelf={shelf} {...props} />
        ))}
      </List>
      <RemoveFromSessionDialog {...question} />
    </>
  );
}

function SectionHeader({ title }: { title: string }) {
  return (
    <ListSubheader component="div" disableSticky sx={{ lineHeight: 2.5 }}>
      {title}
    </ListSubheader>
  );
}

type ItemProps = {
  /** Whether a search is on, which opens everything it finds. */
  searching: boolean;
  /** Remove rows from the session, asking first when one of their files has several tracks. */
  onRemove: (rows: readonly TrackRow[]) => void;
};

// A row's chevron starts here, by its depth: a Library group's collections sit under its name.
const rowIndent = (depth: number) => 1.5 + depth * 2.5;
// What a row opens to show starts under its name, past the chevron.
const contentIndent = (depth: number) => rowIndent(depth) + 3;

/**
 * A row that opens to show what it holds, the same for a Library group and for any collection,
 * with a link to it on the Collections page.
 */
function Row({
  name,
  detail,
  href,
  depth,
  open,
  onToggle,
}: {
  name: string;
  detail: string;
  href: string;
  depth: number;
  open: boolean;
  onToggle: () => void;
}) {
  const Chevron = open ? ExpandMore : ChevronRight;
  return (
    <ListItem
      disablePadding
      secondaryAction={
        <IconButton
          component={NextLink}
          href={href}
          edge="end"
          size="small"
          label={`Open ${name} in Collections`}
        >
          <ArrowOutward fontSize="small" />
        </IconButton>
      }
    >
      <ListItemButton onClick={onToggle} aria-expanded={open} sx={{ pl: rowIndent(depth) }}>
        <Chevron fontSize="small" sx={{ mr: 0.5, color: "action.active" }} />
        <ListItemText
          primary={name}
          secondary={detail}
          slotProps={{ primary: { noWrap: true, title: name } }}
        />
      </ListItemButton>
    </ListItem>
  );
}

/** A Library group, closed until opened or searched, listing its collections under it. */
function ShelfItem({ shelf, ...props }: ItemProps & { shelf: Shelf }) {
  const [open, setOpen] = useState(false);
  const shown = open || props.searching;
  return (
    <>
      <Row
        name={shelf.name}
        detail={counted(shelf.collections.length, "collection")}
        href={shelf.href}
        depth={0}
        open={shown}
        onToggle={() => setOpen(!open)}
      />
      <Collapse in={shown} unmountOnExit>
        <List dense disablePadding>
          {shelf.collections.map((collection) => (
            <CollectionItem key={collection.id} collection={collection} depth={1} {...props} />
          ))}
        </List>
      </Collapse>
    </>
  );
}

function CollectionItem({
  collection,
  depth,
  ...props
}: ItemProps & { collection: PanelCollection; depth: number }) {
  const [open, setOpen] = useState(false);
  const shown = open || props.searching;
  const { rows, status, listed } = collection;
  const count = rows?.length ?? collection.count;
  return (
    <>
      <Row
        name={collection.name}
        detail={status === "failed" ? "Couldn’t load its tracks" : counted(count, "track")}
        href={collection.href}
        depth={depth}
        open={shown}
        onToggle={() => {
          if (!open && listed) {
            collection.load?.();
          }
          setOpen(!open);
        }}
      />
      <Collapse in={shown} unmountOnExit>
        <CollectionContents collection={collection} indent={contentIndent(depth)} {...props} />
      </Collapse>
    </>
  );
}

/**
 * What an open collection shows: its tracks, after a row that adds them all; or, for a Library
 * collection too big to list, what it holds and a link to it on the Collections page.
 */
function CollectionContents({
  collection,
  indent,
  searching,
  onRemove,
}: ItemProps & { collection: PanelCollection; indent: number }) {
  const { rows, status, href, session } = collection;
  if (!collection.listed) {
    return (
      <StatusMessage
        message={[collection.description, "Too many tracks to list here."]
          .filter(Boolean)
          .join(" ")}
        action={
          <Button size="small" component={NextLink} href={href} startIcon={<ArrowOutward />}>
            Open in Collections
          </Button>
        }
        sx={{ pl: indent, pr: 2, pb: 1 }}
      />
    );
  }
  if (status === "failed") {
    return (
      <StatusMessage
        message="Couldn’t load these tracks."
        action={
          <Button size="small" onClick={() => collection.load?.()}>
            Try again
          </Button>
        }
        sx={{ pl: indent, pr: 2, py: 0.5 }}
      />
    );
  }
  if (!rows) {
    return (
      <LinearProgress aria-label={`Loading ${collection.name}`} sx={{ ml: indent, mr: 2, my: 1 }} />
    );
  }
  const addAll = searching
    ? `Add ${counted(rows.length, "matching track")}`
    : rows.length === 1
      ? "Add 1 track"
      : `Add all ${rows.length} tracks`;
  // A track not in the session adds one; the label says why when it can't.
  const blocked = session && addLabel({ ...session.planAdd([]), adding: 1 }, session.locked);
  // Adding them all says why it can't, as the Collections page does, such as when the session has
  // every file or no room for them.
  const adding = session && addLabel(session.planAdd(rows), session.locked);
  return (
    <List dense disablePadding>
      {session && adding && rows.length > 0 && (
        <ListItem disablePadding>
          <ListItemButton
            onClick={() => session.add(rows)}
            disabled={adding.disabled}
            sx={{ pl: indent, color: "primary.main" }}
          >
            <PlaylistAdd fontSize="small" sx={{ mr: 1 }} />
            <ListItemText primary={adding.disabled ? adding.label : addAll} />
          </ListItemButton>
        </ListItem>
      )}
      {rows.map((row) =>
        session && blocked ? (
          <TrackItem
            key={row.id}
            row={row}
            indent={indent}
            session={session}
            blocked={blocked}
            onRemove={onRemove}
          />
        ) : (
          <ListItem key={row.id} sx={{ pl: indent }}>
            <ListItemText primary={row.title} secondary={row.kind} />
          </ListItem>
        ),
      )}
    </List>
  );
}

/**
 * A track with the In session toggle the Collections page has: a check, when the session shows its
 * file, that removes it, or a button that adds it.
 */
function TrackItem({
  row,
  indent,
  session,
  blocked,
  onRemove,
}: {
  row: TrackRow;
  /** Where its title starts, in spacing units. */
  indent: number;
  session: SessionTracks;
  /** Why a track can't be added now, if it can't. */
  blocked: { label: string; disabled: boolean };
  onRemove: (rows: readonly TrackRow[]) => void;
}) {
  return (
    <ListItem
      sx={{ pl: indent }}
      secondaryAction={
        row.inSession ? (
          <IconButton
            edge="end"
            size="small"
            tone="primary"
            label={session.locked ? blocked.label : `Remove ${row.title} from the session`}
            disabled={session.locked}
            onClick={() => onRemove([row])}
          >
            <CheckCircle fontSize="small" />
          </IconButton>
        ) : (
          <IconButton
            edge="end"
            size="small"
            label={blocked.disabled ? blocked.label : `Add ${row.title} to the session`}
            disabled={blocked.disabled}
            onClick={() => session.add([row])}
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
