"use client";

import Add from "@mui/icons-material/Add";
import ArrowOutward from "@mui/icons-material/ArrowOutward";
import Check from "@mui/icons-material/Check";
import KeyboardArrowDown from "@mui/icons-material/KeyboardArrowDown";
import KeyboardArrowRight from "@mui/icons-material/KeyboardArrowRight";
import PlaylistAdd from "@mui/icons-material/PlaylistAdd";
import Remove from "@mui/icons-material/Remove";
import Box from "@mui/material/Box";
import ButtonBase from "@mui/material/ButtonBase";
import Collapse from "@mui/material/Collapse";
import LinearProgress from "@mui/material/LinearProgress";
import Link from "@mui/material/Link";
import Skeleton from "@mui/material/Skeleton";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import NextLink from "next/link";
import { useState, type ReactNode } from "react";
import { Button } from "../../../shared/ui/Button";
import { IconButton } from "../../../shared/ui/IconButton";
import { InlineAlert } from "../../../shared/ui/InlineAlert";
import { StatusMessage } from "../../../shared/ui/StatusMessage";
import { visuallyHidden } from "../../../shared/ui/theme";
import { tokens } from "../../../shared/ui/tokens";
import { useCollections } from "../CollectionsProvider";
import type { LibraryLoad } from "../collectionsStore";
import { copiesLabel } from "../loadTracks";
import { collectionsPageName } from "../routes";
import type { BuiltIn } from "../schema";
import { addLabel, addOneLabel, type SessionTracks } from "../sessionTracks";
import type { TrackRow } from "../views";
import { CollectionIcon } from "./CollectionIcon";
import { SessionButton, useVersionMenu, VersionMenu } from "./VersionMenu";

/**
 * A collection as the Tracks panel lists it: one of the user's, or a Library collection, whose
 * tracks load when it is opened or searched, so until then it has only its track count.
 */
export type PanelCollection = {
  /** Unique across the panel, as Library and user collection IDs could meet. */
  id: string;
  /** The user's collection it is; the Library's have none. */
  collectionId?: string;
  name: string;
  description?: string;
  /** Which built-in collection it is, if it is one; the Library's are none. */
  builtIn: BuiltIn | null;
  /** How many tracks it holds. */
  count: number;
  /** Its tracks, marked with how the session stands with them, once loaded. */
  rows: TrackRow[] | undefined;
  /**
   * Those of `rows` the search finds, or all of them while nothing is searched. A search of the
   * Library gives the tracks it finds alone, without the rest.
   */
  matches: TrackRow[] | undefined;
  /** How many of its tracks the search finds, while searching. */
  found?: number;
  /** How loading a Library collection's tracks went, if it was asked for. */
  status?: LibraryLoad["status"];
  /** The open session, to add its tracks to: a Library collection's keep their data source fixed. */
  session: SessionTracks | undefined;
  /**
   * Whether the panel lists its tracks, or only the Collections page does; while searching,
   * whether it lists those the search finds.
   */
  listed: boolean;
  /** Load a Library collection's tracks, resolving them, or undefined if they couldn't load. */
  load?: () => Promise<TrackRow[] | undefined>;
  /** Metadata to use for collapsed groups of tracks and their short labels. */
  trackGroups?: { groupBy: string; labelBy: string };
  /** Its place on the Collections page. */
  href: string;
};

const counted = (n: number, noun: string) => `${n} ${noun}${n === 1 ? "" : "s"}`;

/** The panel's rows and cards share one corner radius (8px). */
const radius = tokens.radius.button;

// A 20px icon in a 30px box, as the panel's icon buttons are, so icons and buttons line up.
const iconBoxSx = {
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  flexShrink: 0,
  width: 30,
  height: 30,
} as const;

/**
 * Stacked and clamped text keeps its full line height, as in the design: the theme trims text to
 * its letters, which would butt one line against the next and clip a clamped line's ascenders.
 */
// The longhand, as the theme's shorthand would win a merge under the same key.
const untrimmedSx = { textBoxTrim: "none" } as const;

/** One line, ending with an ellipsis when it doesn't fit. */
const oneLineSx = {
  ...untrimmedSx,
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap",
} as const;

/** Text that wraps to three lines at most, then ends with an ellipsis. */
const threeLinesSx = {
  ...untrimmedSx,
  display: "-webkit-box",
  WebkitLineClamp: 3,
  WebkitBoxOrient: "vertical",
  overflow: "hidden",
  overflowWrap: "anywhere",
} as const;

const cardSx = {
  border: 1,
  borderColor: "divider",
  borderRadius: radius,
  overflow: "hidden",
  bgcolor: "background.default",
} as const;

/**
 * A collection as a card: its name and how many tracks it holds and the session shows, a button
 * that adds them all, and, once opened, its tracks, each with a button that adds it, a check that
 * removes it, or the menu of a track the session shows another version of, then a link to the collection on the Collections page. A collection too big
 * for the panel opens to that link alone. While searching, a card opens to show the tracks it
 * finds; a Library collection found by its name alone stays closed, as it is unsearched, and
 * loads its tracks once opened.
 */
export function PanelCollectionCard({
  collection,
  searching,
  onRemove,
}: {
  collection: PanelCollection;
  /** Whether a search is on, which opens every card it finds tracks in. */
  searching: boolean;
  /** Remove rows from the session, asking first when one of them takes several tracks. */
  onRemove: (rows: readonly TrackRow[]) => void;
}) {
  // Opening or closing a card holds while the search stays on or off; then the search decides.
  const [choice, setChoice] = useState<{ open: boolean; searching: boolean }>();
  const open =
    choice && choice.searching === searching
      ? choice.open
      : searching && collection.found !== undefined;
  const { name, listed } = collection;
  const Chevron = open ? KeyboardArrowDown : KeyboardArrowRight;
  return (
    <Box sx={cardSx}>
      <Box
        sx={{
          display: "flex",
          alignItems: "flex-start",
          gap: 0.5,
          minHeight: 48,
          pl: 0.25,
          pr: 0.5,
          "&:hover": { bgcolor: "action.hover" },
        }}
      >
        <ButtonBase
          aria-expanded={open}
          onClick={() => {
            // oxlint-disable-next-line typescript/no-floating-promises -- Library loads report failures in `library` and always resolve.
            if (!open && listed) void collection.load?.();
            setChoice({ open: !open, searching });
          }}
          sx={{
            flex: 1,
            minWidth: 0,
            display: "flex",
            alignItems: "flex-start",
            justifyContent: "flex-start",
            gap: 0.5,
            textAlign: "left",
            borderRadius: radius,
            "&.Mui-focusVisible": { bgcolor: "action.focus" },
          }}
        >
          <Box sx={iconBoxSx}>
            <Chevron fontSize="small" />
          </Box>
          <Box sx={{ ...iconBoxSx, width: 16 }}>
            <CollectionIcon builtIn={collection.builtIn} count={collection.count} size={16} />
          </Box>
          <Box sx={{ flex: 1, minWidth: 0, py: "5px", pr: 0.5 }}>
            <Typography variant="body2" title={name} sx={threeLinesSx}>
              {name}
            </Typography>
            <Typography variant="caption" component="p" color="text.secondary" sx={oneLineSx}>
              {cardDetail(collection)}
            </Typography>
          </Box>
        </ButtonBase>
        <AddAll collection={collection} searching={searching} />
      </Box>
      <Collapse in={open} unmountOnExit>
        <CardContents collection={collection} onRemove={onRemove} />
      </Collapse>
    </Box>
  );
}

/** What a card's second line says: how many tracks, how many the session shows or the search finds. */
function cardDetail({ count, rows, found, status }: PanelCollection) {
  if (status === "failed") return "Couldn’t load its tracks";
  const tracks = counted(count, "track");
  if (found !== undefined) return `${found} of ${tracks} match`;
  // Counted with any version it shows, as an add skips them all.
  const shown = rows?.filter(({ inSession }) => inSession && inSession.state !== "none").length;
  return shown ? `${tracks} · ${shown} in session` : tracks;
}

/**
 * The card's button that adds every track, or every one the search finds, to the session; a
 * check once the session shows them all; or a dimmed button that says why it can't add them.
 */
function AddAll({ collection, searching }: { collection: PanelCollection; searching: boolean }) {
  const action = addAllAction(collection, searching);
  if (action.kind === "added")
    return (
      <Box title={action.label} sx={iconBoxSx}>
        <Check fontSize="small" color="primary" titleAccess={action.label} />
      </Box>
    );
  const button = (
    <IconButton
      size="small"
      tone="primary"
      label={action.label}
      disabled={action.kind === "blocked"}
      onClick={action.kind === "add" ? action.add : undefined}
    >
      <PlaylistAdd fontSize="small" />
    </IconButton>
  );
  // A disabled button takes no pointer, so its reason shows from around it.
  return action.kind === "blocked" ? (
    <Box component="span" title={action.label} sx={{ display: "inline-flex" }}>
      {button}
    </Box>
  ) : (
    button
  );
}

type AddAllAction =
  | { kind: "add"; label: string; add: () => void }
  | { kind: "added"; label: string }
  | { kind: "blocked"; label: string };

function addAllAction(collection: PanelCollection, searching: boolean): AddAllAction {
  const { session, count, listed, status, matches } = collection;
  const blocked = (label: string): AddAllAction => ({ kind: "blocked", label });
  if (!session) return blocked("Open a session to add tracks");
  if (session.locked) return blocked("Agent has control");
  if (count === 0) return blocked("This collection is empty");
  if (!listed) return blocked("Too many tracks to add here");
  if (status === "failed") return blocked("Couldn’t load its tracks");
  if (!matches) {
    if (status === "loading" || !collection.load) return blocked("Loading its tracks");
    // A Library collection nobody opened yet loads its tracks, then adds them.
    const load = collection.load;
    return {
      kind: "add",
      label: `Add all ${counted(count, "track")} to the session`,
      add: () => void load().then((rows) => rows && session.add(rows)),
    };
  }
  const plan = session.planAdd(matches);
  if (plan.adding === 0)
    return {
      kind: "added",
      label: searching ? "The session shows every track found" : "The session shows every track",
    };
  const reason = addLabel(plan);
  if (reason.disabled) return blocked(reason.label);
  const tracks = searching
    ? counted(matches.length, "matching track")
    : matches.length === 1
      ? "1 track"
      : `all ${matches.length} tracks`;
  const less = [
    ...(plan.skipped === 0 ? [] : [`${plan.skipped} already in session`]),
    ...(plan.copies === 0 ? [] : [`${copiesLabel(plan.copies)} left out`]),
  ].join(", ");
  return {
    kind: "add",
    label: `Add ${tracks} to the session${less && ` (${less})`}`,
    add: () => session.add(matches),
  };
}

/**
 * What an open card shows: its tracks, or why it has none to show, then a link to it on the
 * Collections page. One too big for the panel says so in a notice with that link.
 */
function CardContents({
  collection,
  onRemove,
}: {
  collection: PanelCollection;
  onRemove: (rows: readonly TrackRow[]) => void;
}) {
  const { name, matches, status, href, session, count } = collection;
  if (!collection.listed)
    return (
      <Box sx={{ px: 1, pb: 1.25 }}>
        <InlineAlert
          severity="info"
          icon={false}
          sx={{ px: 1, py: 0.5, borderRadius: 1, typography: "caption" }}
        >
          {collection.found === undefined ? (
            <>
              {collection.description && <Box component="span">{collection.description} </Box>}
              Too many tracks to list here.{" "}
            </>
          ) : (
            `The search finds ${collection.found} tracks, too many to list here. `
          )}
          <Link
            component={NextLink}
            href={href}
            color="inherit"
            sx={{ fontWeight: "fontWeightBold" }}
          >
            Open
            <Box component="span" sx={visuallyHidden}>
              {` ${name}`}
            </Box>{" "}
            in {collectionsPageName} →
          </Link>
        </InlineAlert>
      </Box>
    );
  let content;
  if (status === "failed")
    content = (
      <StatusMessage
        tone="error"
        message="Couldn’t load these tracks."
        action={
          <Button size="small" onClick={() => void collection.load?.()}>
            Try again
          </Button>
        }
        sx={{ px: 1, py: 1 }}
      />
    );
  else if (!matches)
    content = <LinearProgress aria-label={`Loading ${name}`} sx={{ mx: 1, my: 1.5 }} />;
  else if (count === 0)
    content = (
      <Typography
        variant="body2"
        component="p"
        color="text.secondary"
        sx={{ px: 1, py: 1.5, textAlign: "center" }}
      >
        This collection is empty.
      </Typography>
    );
  else {
    // Why a track can't be added now, if it can't, the same for every track of the card.
    const blocked = session && addOneLabel(session);
    const groups = collection.trackGroups;
    const renderTrack = (row: TrackRow) => (
      <TrackItem
        key={row.id}
        row={row}
        label={groups ? String(row.entry.metadata?.[groups.labelBy] ?? row.title) : row.title}
        session={session && blocked && { tracks: session, blocked }}
        collectionId={collection.collectionId}
        onRemove={onRemove}
      />
    );
    content = (
      <Box sx={{ borderLeft: 1, borderColor: "divider", pl: 0.5 }}>
        {groups
          ? [...Map.groupBy(matches, (row) => row.entry.metadata?.[groups.groupBy])].map(
              ([name, rows]) =>
                name === undefined ? (
                  rows.map(renderTrack)
                ) : (
                  <TrackGroup key={String(name)} name={String(name)}>
                    {rows.map(renderTrack)}
                  </TrackGroup>
                ),
            )
          : matches.map(renderTrack)}
      </Box>
    );
  }
  return (
    <Box sx={{ pl: 1.75, pr: 0.5, pb: 0.5 }}>
      {content}
      <Button
        component={NextLink}
        href={href}
        size="small"
        endIcon={<ArrowOutward />}
        sx={{ mt: 0.5, typography: "caption" }}
      >
        Open
        <Box component="span" sx={visuallyHidden}>
          {` ${name}`}
        </Box>
        &nbsp;in {collectionsPageName}
      </Button>
    </Box>
  );
}

function TrackGroup({ name, children }: { name: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const Chevron = open ? KeyboardArrowDown : KeyboardArrowRight;
  return (
    <Box>
      <ButtonBase
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        sx={{
          display: "flex",
          justifyContent: "flex-start",
          gap: 0.5,
          width: "100%",
          minHeight: 36,
          px: 0.25,
          borderRadius: radius,
          "&:hover, &.Mui-focusVisible": { bgcolor: "action.hover" },
        }}
      >
        <Chevron fontSize="small" />
        <Typography variant="body2">{name}</Typography>
      </ButtonBase>
      <Collapse in={open} unmountOnExit sx={{ pl: 2.5 }}>
        {children}
      </Collapse>
    </Box>
  );
}

/** A track's buttons for the session. */
const looks = {
  add: { icon: <Add fontSize="small" />, tone: "primary" },
  remove: {
    icon: (
      <>
        <Check className="added" fontSize="small" />
        <Remove className="remove" fontSize="small" />
      </>
    ),
    tone: "primary",
    // The check turns into a minus on hover and focus, as it removes the track.
    sx: {
      "& .remove": { display: "none" },
      "&:hover, &.Mui-focusVisible": {
        "& .added": { display: "none" },
        "& .remove": { display: "inline-block" },
      },
    },
  },
} as const;

/**
 * A track: its title, with its details on hover or focus, and, with a session open, a button
 * that adds it, a check, when the session shows it, that removes it, or, when the session shows
 * another version, the button that opens their menu.
 */
function TrackItem({
  row,
  label,
  session,
  collectionId,
  onRemove,
}: {
  row: TrackRow;
  label: string;
  /** The open session, and why a track can't be added to it now, if it can't. */
  session: { tracks: SessionTracks; blocked: { label: string; disabled: boolean } } | undefined;
  collectionId: string | undefined;
  onRemove: (rows: readonly TrackRow[]) => void;
}) {
  const assembly = useCollections((state) => state.assembly);
  const [menu, setMenu] = useVersionMenu(row);
  return (
    <>
      <Tooltip
        title={<TrackDetails row={row} />}
        describeChild
        placement="bottom-start"
        enterDelay={600}
        enterNextDelay={300}
        slotProps={{
          tooltip: {
            sx: {
              maxWidth: 269,
              px: 1.5,
              py: 1.25,
              bgcolor: "background.paper",
              color: "text.primary",
              border: 1,
              borderColor: "divider",
              borderRadius: radius,
              boxShadow: 6,
            },
          },
        }}
      >
        <Box
          sx={{
            display: "flex",
            alignItems: "center",
            gap: 0.25,
            minHeight: 40,
            pl: 0.25,
            pr: 0.5,
            borderRadius: radius,
            "&:hover": { bgcolor: "action.hover" },
          }}
        >
          <Typography
            variant="body2"
            sx={{ ...threeLinesSx, flex: 1, minWidth: 0, px: 0.5, py: "5px" }}
          >
            {label}
          </Typography>
          <Typography variant="caption" color="text.secondary" sx={{ flexShrink: 0, px: 0.75 }}>
            {assembly}
          </Typography>
          {session && (
            <SessionButton
              row={row}
              session={session.tracks}
              blocked={session.blocked}
              looks={looks}
              menuOpen={menu !== null}
              onOpenMenu={setMenu}
              onRemove={onRemove}
            />
          )}
        </Box>
      </Tooltip>
      {session && row.inSession?.state === "other" && (
        <VersionMenu
          row={row}
          session={session.tracks}
          collectionId={collectionId}
          onRemove={onRemove}
          anchor={menu}
          onClose={() => setMenu(null)}
        />
      )}
    </>
  );
}

/** At most this many of a track's metadata fields show in its details. */
const maxDetailFields = 3;

/**
 * A track's details: its full title, then its first metadata fields, in its own order, as fields
 * differ from one collection to the next; a track without any shows its kind and file type.
 */
function TrackDetails({ row }: { row: TrackRow }) {
  const metadata = Object.entries(row.entry.metadata ?? {})
    .filter(([, value]) => value !== null && value !== "")
    .slice(0, maxDetailFields)
    .map(([label, value]) => [label, String(value)] as const);
  const fields =
    metadata.length > 0
      ? metadata
      : ([
          ["Kind", row.kind],
          ["File type", row.fileType],
        ] as const);
  return (
    <Box sx={{ display: "flex", flexDirection: "column", gap: 0.75 }}>
      <Typography variant="subtitle2" component="p" sx={untrimmedSx}>
        {row.title}
      </Typography>
      {fields.map(([label, value]) => (
        <Box key={label}>
          <Typography variant="caption" component="p" color="text.secondary" sx={untrimmedSx}>
            {label}
          </Typography>
          <Typography variant="body2" component="p" sx={untrimmedSx}>
            {value}
          </Typography>
        </Box>
      ))}
    </Box>
  );
}

/** A card's outline while the user's collections load. */
export function PanelCardSkeleton() {
  return (
    <Box sx={{ ...cardSx, display: "flex", alignItems: "center", gap: 1, minHeight: 48, px: 1.5 }}>
      <Skeleton variant="circular" width={16} height={16} />
      <Box sx={{ flex: 1 }}>
        <Skeleton width="70%" />
        <Skeleton width="40%" />
      </Box>
    </Box>
  );
}
