"use client";

import Add from "@mui/icons-material/Add";
import ArrowOutward from "@mui/icons-material/ArrowOutward";
import Folder from "@mui/icons-material/Folder";
import KeyboardArrowRight from "@mui/icons-material/KeyboardArrowRight";
import AlertTitle from "@mui/material/AlertTitle";
import Box from "@mui/material/Box";
import Breadcrumbs from "@mui/material/Breadcrumbs";
import ButtonBase from "@mui/material/ButtonBase";
import LinearProgress from "@mui/material/LinearProgress";
import Link from "@mui/material/Link";
import Tab from "@mui/material/Tab";
import Tabs from "@mui/material/Tabs";
import Typography from "@mui/material/Typography";
import NextLink from "next/link";
import { useEffect, useId, useState, type ReactNode } from "react";
import { Button } from "../../../shared/ui/Button";
import { IconButton } from "../../../shared/ui/IconButton";
import { InlineAlert } from "../../../shared/ui/InlineAlert";
import { SearchField } from "../../../shared/ui/SearchField";
import { StatusMessage } from "../../../shared/ui/StatusMessage";
import { visuallyHidden } from "../../../shared/ui/theme";
import { tokens } from "../../../shared/ui/tokens";
import { AddTracksDialog } from "../../browser/components/AddTracksDialog";
import { maxSessionTracks } from "../../browser/limits";
import { addTracksFromUrls } from "../../browser/urlTracks";
import { useCollections } from "../CollectionsProvider";
import type { CollectionsState } from "../collectionsStore";
import { libraryCollections, libraryGroups } from "../library";
import { collectionsPageName, viewPath } from "../routes";
import {
  asksBeforeRemoving,
  useSessionTracks,
  type OpenSession,
  type RemovePlan,
  type SessionTracks,
} from "../sessionTracks";
import { markInSession, searchTracks, trackRow, type TrackRow } from "../views";
import {
  PanelCardSkeleton,
  PanelCollectionCard,
  type PanelCollection,
} from "./PanelCollectionCard";
import { RemoveFromSessionDialog } from "./RemoveFromSessionDialog";
import { SaveSessionTracksDialog } from "./SaveSessionTracksDialog";

type PanelTab = "mine" | "library";

const counted = (n: number, noun: string) => `${n} ${noun}${n === 1 ? "" : "s"}`;

/**
 * Adds tracks to the open session: from the user's collections and the Library, in two tabs,
 * one at a time or a whole collection at once, or from files by URL (Add custom tracks). A track
 * whose file the session shows has a check, which removes it, as on the Collections page, whose
 * session actions and Undo this shares. One search looks through both tabs. Every collection
 * links to its place on the Collections page; one bigger than a session lists its tracks only
 * there, where they can be searched and filtered. The session's tracks can also be saved to a
 * collection. `session` is the open one, or undefined when none is open; the app passes it in,
 * as collections don't depend on sessions.
 */
export function CollectionTracksPanel({ session }: { session: OpenSession | undefined }) {
  const status = useCollections((state) => state.status);
  const load = useCollections((state) => state.load);
  const [search, setSearch] = useState("");
  // Signed out, there's only the Library, so it shows until the user picks a tab.
  const [chosenTab, setTab] = useState<PanelTab>();
  const tab = chosenTab ?? (status === "signed-out" ? "library" : "mine");
  const [saving, setSaving] = useState(false);
  const [addingCustom, setAddingCustom] = useState(false);
  useEffect(() => void load(), [load]);
  // The browser beside the panel shows what's added, so an add offers Undo but no Open.
  const own = useSessionTracks(session, false, { offerOpen: false });
  const shared = useSessionTracks(session, true, { offerOpen: false });
  const { remove, question } = useRemoveFromSession(session, own);
  const [group, setGroup] = useState<string>();
  const lists = usePanelLists({ own, shared, search, group });
  const ids = useId();
  const tabId = (name: PanelTab) => `${ids}-${name}`;
  const card = (collection: PanelCollection) => (
    <PanelCollectionCard
      key={collection.id}
      collection={collection}
      searching={lists.searching}
      onRemove={remove}
    />
  );
  const tabs: Record<PanelTab, ReactNode> = {
    mine: <MineTab lists={lists} card={card} onTab={setTab} onClear={() => setSearch("")} />,
    library: (
      <LibraryTab
        lists={lists}
        card={card}
        group={group}
        onGroup={setGroup}
        onTab={setTab}
        onClear={() => setSearch("")}
      />
    ),
  };
  const browseView =
    tab === "mine"
      ? ({ kind: "mine" } as const)
      : lists.group
        ? ({ kind: "libraryGroup", id: lists.group.id } as const)
        : ({ kind: "library" } as const);
  return (
    <Box sx={{ display: "flex", flexDirection: "column", flexGrow: 1, minHeight: 0 }}>
      <Box sx={{ display: "flex", flexDirection: "column", gap: 1.25, px: 1, pb: 1.25 }}>
        <Tabs
          value={tab}
          onChange={(_, value: PanelTab) => setTab(value)}
          variant="fullWidth"
          aria-label="Collections to add tracks from"
          sx={{ "& .MuiTab-root": { textTransform: "none", minHeight: 42 } }}
        >
          {(["mine", "library"] as const).map((name) => (
            <Tab
              key={name}
              value={name}
              label={name === "mine" ? "My collections" : "Library"}
              id={`${tabId(name)}-tab`}
              aria-controls={`${tabId(name)}-panel`}
            />
          ))}
        </Tabs>
        <SearchField
          label="Search tracks"
          placeholder={
            status === "signed-out" ? "Search the Library" : "Search tracks in both tabs"
          }
          value={search}
          onChange={setSearch}
        />
        <Button
          variant="primary"
          size="small"
          fullWidth
          startIcon={<Add />}
          disabled={!session || session.locked}
          onClick={() => setAddingCustom(true)}
        >
          Add custom tracks
        </Button>
        {!session && <StatusMessage message="Open a session to add tracks to it." />}
        {lists.searching && <SearchSummary lists={lists} signedOut={status === "signed-out"} />}
      </Box>
      <Box
        role="tabpanel"
        id={`${tabId(tab)}-panel`}
        aria-labelledby={`${tabId(tab)}-tab`}
        sx={{ flexGrow: 1, minHeight: 0, overflow: "auto", px: 1, pb: 1 }}
      >
        {tabs[tab]}
      </Box>
      <Box
        sx={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 0.5,
          p: 1,
          borderTop: 1,
          borderColor: "divider",
        }}
      >
        <SaveButton reason={saveBlocked(session, own, status)} onClick={() => setSaving(true)} />
        <Button component={NextLink} href={viewPath(browseView)} size="small">
          Browse all in {collectionsPageName}
        </Button>
      </Box>
      <RemoveFromSessionDialog {...question} />
      {session && (
        <>
          <SaveSessionTracksDialog
            open={saving}
            trackStore={session.trackStore}
            onClose={() => setSaving(false)}
          />
          {/* It renders outside the panel, which an agent's control makes inert, so it closes then. */}
          <AddTracksDialog
            add={(requests, signal) => addTracksFromUrls(session.trackStore, requests, signal)}
            open={addingCustom && !session.locked}
            onClose={() => setAddingCustom(false)}
          />
        </>
      )}
    </Box>
  );
}

/** Why Save session tracks can't save now, if it can't. */
function saveBlocked(
  session: OpenSession | undefined,
  tracks: SessionTracks | undefined,
  status: CollectionsState["status"],
) {
  if (status === "signed-out") return "Sign in to save tracks to a collection";
  if (!session) return "Open a session to save its tracks";
  if (tracks && tracks.files.size === 0) return "The session has no tracks to save";
  return undefined;
}

function SaveButton({ reason, onClick }: { reason: string | undefined; onClick: () => void }) {
  const button = (
    <Button
      variant="secondary"
      size="small"
      fullWidth
      disabled={reason !== undefined}
      onClick={onClick}
    >
      Save session tracks
    </Button>
  );
  // A disabled button takes no pointer, so its reason shows from around it.
  return reason ? (
    <Box component="span" title={reason} sx={{ display: "block", width: 1 }}>
      {button}
    </Box>
  ) : (
    button
  );
}

/** A Library group as the panel lists it, with the collections it shows. */
type Shelf = { id: string; name: string; collections: PanelCollection[] };

/** What the panel lists, after the search. */
type PanelLists = {
  searching: boolean;
  /** The search as typed, trimmed, to quote in messages. */
  query: string;
  status: CollectionsState["status"];
  /** The user's collections the search finds, or all of them. */
  mine: PanelCollection[];
  /** Library groups with the collections the search finds, or all of them. */
  shelves: Shelf[];
  /** The Library group open in the Library tab, if one is and the assembly has it. */
  group: Shelf | undefined;
  /** Whether the search is still loading Library collections to look through. */
  searchingLibrary: boolean;
  /** What the search finds in each tab: its tracks, and big collections found by name. */
  found: Record<PanelTab, number>;
  retry: () => void;
};

/**
 * Whether the panel lists a collection's tracks. One with more tracks than a session holds
 * couldn't be added whole, and is too long to scroll, so only the Collections page lists them.
 */
const fitsSession = (count: number) => count <= maxSessionTracks;

/** Whether every word of the search is in the name, ignoring case. */
const nameMatches = (name: string, search: string) => {
  const lower = name.toLocaleLowerCase("en-US");
  return search
    .toLocaleLowerCase("en-US")
    .split(/\s+/)
    .filter(Boolean)
    .every((word) => lower.includes(word));
};

function usePanelLists({
  own,
  shared,
  search,
  group: groupId,
}: {
  own: SessionTracks | undefined;
  shared: SessionTracks | undefined;
  search: string;
  group: string | undefined;
}): PanelLists {
  const assembly = useCollections((state) => state.assembly);
  const status = useCollections((state) => state.status);
  const collections = useCollections((state) => state.collections);
  const library = useCollections((state) => state.library);
  const loadLibrary = useCollections((state) => state.loadLibrary);
  const load = useCollections((state) => state.load);
  const query = search.trim();
  const searching = query !== "";
  const groups = libraryGroups(assembly);
  const openGroup = groups.find(({ id }) => id === groupId);
  // A search looks through the tracks of the Library collections the panel lists, and an open
  // group shows whether the session has its collections' tracks, so both load them.
  const wanted = (
    searching ? libraryCollections(assembly) : (openGroup?.collections ?? [])
  ).flatMap(({ id, trackCount }) => (fitsSession(trackCount) ? [id] : []));
  const wantedKey = wanted.join("\n");
  useEffect(() => {
    if (wantedKey === "") return;
    // oxlint-disable-next-line typescript/no-floating-promises -- Library loads report failures in `library` and always resolve.
    void loadLibrary(wantedKey.split("\n"));
  }, [wantedKey, loadLibrary]);

  const mine: PanelCollection[] = collections.map(({ id, name, tracks }) => {
    const rows = markInSession(tracks.map(trackRow), own?.files);
    return {
      id,
      name,
      count: tracks.length,
      rows,
      matches: searchTracks(rows, query),
      session: own,
      listed: fitsSession(tracks.length),
      href: viewPath({ kind: "collection", id }),
    };
  });
  const shelves: Shelf[] = groups.map((shelf) => ({
    id: shelf.id,
    name: shelf.name,
    collections: shelf.collections.map(({ id, name, description, trackCount }) => {
      const listed = fitsSession(trackCount);
      const loaded = listed ? library[id] : undefined;
      const rows =
        loaded?.status === "ready"
          ? markInSession(loaded.tracks.map(trackRow), shared?.files)
          : undefined;
      return {
        id: `library:${id}`,
        name,
        description,
        count: trackCount,
        rows,
        matches: rows && searchTracks(rows, query),
        status: loaded?.status,
        session: shared,
        listed,
        load: async () => (await loadLibrary([id]))?.map(trackRow),
        href: viewPath({ kind: "libraryCollection", id }),
      };
    }),
  }));
  // A search leaves out the collections it finds nothing in. One that couldn't load stays, to
  // try again. One whose tracks only the Collections page lists is found by name.
  const visible = (shown: PanelCollection[]) =>
    searching
      ? shown.filter(({ name, matches, status: loadStatus, listed }) =>
          listed ? (matches?.length ?? 0) > 0 || loadStatus === "failed" : nameMatches(name, query),
        )
      : shown;
  const found = (shown: PanelCollection[]) =>
    shown.reduce((sum, { listed, matches }) => sum + (listed ? (matches?.length ?? 0) : 1), 0);
  const shownMine = visible(mine);
  const shownShelves = shelves
    .map((shelf) => ({ ...shelf, collections: visible(shelf.collections) }))
    .filter(({ collections: shown }) => !searching || shown.length > 0);
  return {
    searching,
    query,
    status,
    mine: shownMine,
    shelves: shownShelves,
    group: shelves.find(({ id }) => id === groupId),
    searchingLibrary:
      searching && wanted.some((id) => (library[id]?.status ?? "loading") === "loading"),
    found: {
      mine: status === "ready" ? found(shownMine) : 0,
      library: found(shownShelves.flatMap(({ collections: shown }) => shown)),
    },
    retry: () => void load(),
  };
}

type TabProps = {
  lists: PanelLists;
  card: (collection: PanelCollection) => ReactNode;
  onTab: (tab: PanelTab) => void;
  onClear: () => void;
};

/** The user's collections, or why they don't show. */
function MineTab({ lists, card, onTab, onClear }: TabProps) {
  const { status, mine, searching } = lists;
  if (status === "signed-out")
    return (
      <PanelMessage message="Sign in to keep your own collections. The Library is open to everyone." />
    );
  if (status === "unavailable")
    return (
      <InlineAlert severity="error" actionLabel="Try again" onAction={lists.retry}>
        <AlertTitle>Couldn’t load your collections</AlertTitle>
        Check your connection and try again.
      </InlineAlert>
    );
  if (status !== "ready")
    return (
      <CardList>
        <Box component="output" sx={visuallyHidden}>
          Loading your collections
        </Box>
        {Array.from({ length: 5 }, (_, index) => (
          <PanelCardSkeleton key={index} />
        ))}
      </CardList>
    );
  if (searching && mine.length === 0)
    return <NoMatches lists={lists} tab="mine" onTab={onTab} onClear={onClear} />;
  if (mine.length === 0)
    return <PanelMessage message="No collections yet. Save the session’s tracks to start one." />;
  return <CardList>{mine.map(card)}</CardList>;
}

/**
 * The Library: its groups, then one group's collections once opened; while searching, every
 * group's collections the search finds, under the group's name.
 */
function LibraryTab({
  lists,
  card,
  group,
  onGroup,
  onTab,
  onClear,
}: TabProps & { group: string | undefined; onGroup: (group: string | undefined) => void }) {
  const { shelves, searching, searchingLibrary } = lists;
  if (searching) {
    if (shelves.length === 0)
      return searchingLibrary ? (
        <LinearProgress aria-label="Searching the Library" sx={{ my: 1 }} />
      ) : (
        <NoMatches lists={lists} tab="library" onTab={onTab} onClear={onClear} />
      );
    return (
      <>
        {searchingLibrary && <LinearProgress aria-label="Searching the Library" sx={{ mb: 1 }} />}
        {shelves.map((shelf) => (
          <Box key={shelf.id} component="section" aria-label={shelf.name} sx={{ mb: 1.5 }}>
            <Typography
              variant="caption"
              component="h3"
              color="text.secondary"
              sx={{ display: "flex", alignItems: "center", gap: 0.5, mb: 0.5 }}
            >
              <Folder sx={{ fontSize: 14 }} />
              {shelf.name}
            </Typography>
            <CardList>{shelf.collections.map(card)}</CardList>
          </Box>
        ))}
      </>
    );
  }
  if (group && lists.group)
    return (
      <>
        <Box sx={{ display: "flex", alignItems: "center", gap: 0.5, mb: 1, minHeight: 30 }}>
          <Breadcrumbs aria-label="Library path" sx={{ flex: 1, minWidth: 0, typography: "body2" }}>
            <Link
              component="button"
              type="button"
              color="text.secondary"
              onClick={() => onGroup(undefined)}
            >
              Library
            </Link>
            <Typography variant="body2" color="text.primary" aria-current="page">
              {lists.group.name}
            </Typography>
          </Breadcrumbs>
          <IconButton
            component={NextLink}
            href={viewPath({ kind: "libraryGroup", id: lists.group.id })}
            size="small"
            label={`Open ${lists.group.name} in ${collectionsPageName}`}
          >
            <ArrowOutward fontSize="small" />
          </IconButton>
        </Box>
        <CardList>{lists.group.collections.map(card)}</CardList>
      </>
    );
  if (shelves.length === 0)
    return <PanelMessage message="The Library has no collections for this assembly yet." />;
  return (
    <Box sx={{ display: "flex", flexDirection: "column", gap: 0.5 }}>
      {shelves.map((shelf) => (
        <GroupRow key={shelf.id} shelf={shelf} onOpen={() => onGroup(shelf.id)} />
      ))}
    </Box>
  );
}

/** A Library group, which opens to its collections. */
function GroupRow({ shelf, onOpen }: { shelf: Shelf; onOpen: () => void }) {
  return (
    <ButtonBase
      onClick={onOpen}
      sx={{
        display: "flex",
        alignItems: "center",
        gap: 0.5,
        minHeight: 42,
        pl: 0.5,
        pr: 0.5,
        borderRadius: tokens.radius.button,
        textAlign: "left",
        "&:hover": { bgcolor: "action.hover" },
        "&.Mui-focusVisible": { bgcolor: "action.focus" },
      }}
    >
      <Folder sx={{ fontSize: 16, color: "primary.main" }} />
      <Typography variant="body2" sx={{ flex: 1, minWidth: 0 }} noWrap>
        {shelf.name}
      </Typography>
      <Typography variant="caption" color="text.secondary">
        {counted(shelf.collections.length, "collection")}
      </Typography>
      <Box sx={{ display: "flex", width: 30, justifyContent: "center" }}>
        <KeyboardArrowRight fontSize="small" />
      </Box>
    </ButtonBase>
  );
}

function CardList({ children }: { children: ReactNode }) {
  return <Box sx={{ display: "flex", flexDirection: "column", gap: 1 }}>{children}</Box>;
}

/** A quiet message where a list would be, with buttons below it when given. */
function PanelMessage({ message, actions }: { message: string; actions?: ReactNode }) {
  return (
    <Box
      component="output"
      sx={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: 0.5,
        px: 1,
        py: 1.5,
      }}
    >
      <Typography variant="body2" color="text.secondary" sx={{ alignSelf: "stretch" }}>
        {message}
      </Typography>
      {actions}
    </Box>
  );
}

/** How many tracks the search finds in each tab. */
function SearchSummary({ lists, signedOut }: { lists: PanelLists; signedOut: boolean }) {
  const library = lists.searchingLibrary ? "…" : String(lists.found.library);
  return (
    <Typography variant="caption" component="output" color="text.secondary">
      {signedOut
        ? `${library} in Library`
        : `${lists.found.mine} in My collections · ${library} in Library`}
    </Typography>
  );
}

/**
 * Says the search finds nothing in a tab, offering the other tab when the search finds
 * something there, and to clear the search.
 */
function NoMatches({ lists, tab, onTab, onClear }: Omit<TabProps, "card"> & { tab: PanelTab }) {
  const other: PanelTab = tab === "mine" ? "library" : "mine";
  const names: Record<PanelTab, string> = { mine: "My collections", library: "the Library" };
  const elsewhere = lists.found[other];
  const quoted = `“${lists.query}”`;
  const clear = (
    <Button variant="secondary" size="small" onClick={onClear}>
      Clear search
    </Button>
  );
  if (elsewhere > 0)
    return (
      <PanelMessage
        message={`No tracks in ${names[tab]} match ${quoted}.`}
        actions={
          <>
            <Button size="small" onClick={() => onTab(other)}>
              See {elsewhere} in {other === "mine" ? "My collections" : "Library"}
            </Button>
            {clear}
          </>
        }
      />
    );
  const where = lists.status === "signed-out" ? "the Library" : "My collections or the Library";
  return <PanelMessage message={`No tracks in ${where} match ${quoted}.`} actions={clear} />;
}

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
    if (!session || !plan || plan.tracks === 0) return;
    if (asksBeforeRemoving(plan)) setAsking({ ...plan, rows, signal: session.signal });
    else tracks?.remove(rows);
  };
  const question = {
    open: standing !== undefined,
    // The plan it was asked with is kept while the dialog closes.
    plan: (standing && live) ?? asking,
    onConfirm: () => void (standing && tracks?.remove(standing.rows)),
    onClose: () => setAsking(undefined),
  };
  return { remove, question };
}
