"use client";

import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import { useState } from "react";
import { Button } from "../../../shared/ui/Button";
import { CheckboxField } from "../../../shared/ui/CheckboxField";
import { ColorDot } from "../../../shared/ui/ColorDot";
import { InlineAlert } from "../../../shared/ui/InlineAlert";
import { ModalDialogLayout } from "../../../shared/ui/ModalDialog";
import { SelectField } from "../../../shared/ui/SelectField";
import { TextField } from "../../../shared/ui/TextField";
import type { ResolvedTrack } from "../../browser/urlTracks";
import { urlTrackTypeLabels } from "../../browser/urlTrackTypes";
import { useCollections } from "../CollectionsProvider";
import {
  collectionNameSchema,
  defaultCollectionName,
  maxCollectionTracks,
  maxTracksPerRequest,
  type Collection,
  type TrackEntry,
} from "../schema";
import { useSessionTracks, type AddPlan, type OpenSession } from "../sessionTracks";
import { entryFromTrack } from "../trackEntry";
import { trackFile } from "../trackFile";
import { trackRow } from "../views";

/**
 * Where added tracks go unless the user chooses otherwise: the open session, as from the Tracks
 * panel, or a collection, as from the Collections page, where `id` undefined is the default
 * collection.
 */
export type AddTracksTarget = { kind: "session" } | { kind: "collection"; id: string | undefined };

// The collection choices that aren't a collection's ID: the default collection before the account
// has one, and a new collection.
const newDefault = "default";
const newCollection = "new";

/**
 * What a destination says under its choice: why it can't take the tracks, what it leaves out, or
 * that it `hasAll` of them, which stops adding only when the other destination takes none either.
 */
type Note = { problem?: string; note?: string; hasAll?: string };

const plural = (count: number, one: string, many: string) => (count === 1 ? one : many);

/** What adding to the session would do, as its note. */
function sessionNote(plan: AddPlan | undefined): Note {
  if (!plan || plan.adding === 0)
    return { hasAll: "The session already shows every one of these files." };
  if (plan.adding > plan.room)
    return {
      problem: `The session has room for ${plan.room} more ${plural(plan.room, "track", "tracks")}, not ${plan.adding}. Remove some here or from the session.`,
    };
  if (plan.skipped > 0)
    return {
      note: `${plan.skipped} already in the session ${plural(plan.skipped, "is", "are")} left out there.`,
    };
  return {};
}

/** The entries a collection doesn't have the files of yet, each file once. */
function newEntries(entries: readonly TrackEntry[], collection: Collection | undefined) {
  const had = new Set(collection?.tracks.flatMap(({ entry }) => trackFile(entry) ?? []) ?? []);
  return entries.filter((entry) => {
    const file = trackFile(entry);
    if (file === undefined) return true;
    if (had.has(file)) return false;
    had.add(file);
    return true;
  });
}

/** What saving `fresh` of `total` tracks to a collection would do, as its note. */
function collectionNote({
  fresh,
  total,
  collection,
  name,
  nameMissing,
}: {
  fresh: number;
  total: number;
  collection: Collection | undefined;
  name: string;
  nameMissing: boolean;
}): Note {
  const holding = collection?.tracks.length ?? 0;
  if (fresh === 0) return { hasAll: `${name} already has every one of these files.` };
  if (fresh > maxTracksPerRequest)
    return {
      problem: `A collection takes at most ${maxTracksPerRequest} tracks at once. Add these in smaller batches.`,
    };
  if (holding + fresh > maxCollectionTracks)
    return {
      problem: `A collection holds at most ${maxCollectionTracks} tracks, so ${name} has room for ${maxCollectionTracks - holding}.`,
    };
  if (nameMissing) return { problem: "Name the new collection." };
  if (fresh < total)
    return {
      note: `${total - fresh} already in ${name} ${plural(total - fresh, "is", "are")} left out there.`,
    };
  return {};
}

/** A destination's note, in red when it keeps the tracks from being added. */
function NoteText({ note }: { note: Note }) {
  const text = note.problem ?? note.note ?? note.hasAll;
  if (!text) return null;
  return (
    <Typography variant="body2" color={note.problem ? "error" : "text.secondary"}>
      {text}
    </Typography>
  );
}

/** The tracks about to be added, each with its color and type. */
function TrackList({ tracks }: { tracks: readonly ResolvedTrack[] }) {
  return (
    <Box
      component="ul"
      aria-label="Tracks to add"
      sx={{
        m: 0,
        p: 0,
        maxHeight: 220,
        overflow: "auto",
        border: 1,
        borderColor: "divider",
        borderRadius: 1,
      }}
    >
      {tracks.map(({ track, added }) => (
        <Box
          component="li"
          key={added.id}
          sx={{
            listStyle: "none",
            display: "flex",
            alignItems: "center",
            gap: 1,
            px: 1.5,
            py: 0.75,
            "& + &": { borderTop: 1, borderColor: "divider" },
          }}
        >
          <ColorDot color={added.type === "methylc" ? null : track.base.color} size={10} />
          <Typography variant="body2" noWrap sx={{ flexGrow: 1 }}>
            {added.title}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            {urlTrackTypeLabels[added.type]}
          </Typography>
        </Box>
      ))}
    </Box>
  );
}

type AddTracksDestinationProps = {
  tracks: ResolvedTrack[];
  /** Rows not ready, which aren't added. */
  left: number;
  target: AddTracksTarget;
  session: OpenSession | undefined;
  offerOpen: boolean;
  onBack: () => void;
  onClose: () => void;
};

/** The collection a choice names: one of the user's, or the default collection before it exists. */
function chosenCollection(collections: readonly Collection[], choice: string) {
  if (choice === newDefault) return collections.find(({ isDefault }) => isDefault);
  return collections.find(({ id }) => id === choice);
}

/**
 * The collection chosen for the tracks, which starts as the target's, or the default collection:
 * what it has room for and leaves out, and saving to it.
 */
function useCollectionChoice(target: AddTracksTarget, entries: readonly TrackEntry[]) {
  const collections = useCollections((state) => state.collections);
  const addTracks = useCollections((state) => state.addTracks);
  const createCollection = useCollections((state) => state.createCollection);
  const [choice, setChoice] = useState(
    () =>
      (target.kind === "collection" ? target.id : undefined) ??
      collections.find(({ isDefault }) => isDefault)?.id ??
      newDefault,
  );
  const [newName, setNewName] = useState("");
  const collection = chosenCollection(collections, choice);
  const name =
    choice === newCollection ? "the new collection" : (collection?.name ?? defaultCollectionName);
  const fresh = newEntries(entries, collection);
  const named = collectionNameSchema.safeParse(newName);
  return {
    choice,
    setChoice,
    newName,
    setNewName,
    name,
    /** How many of the tracks it doesn't have yet. */
    fresh: fresh.length,
    options: [
      ...(collections.some(({ isDefault }) => isDefault)
        ? []
        : [{ value: newDefault, label: defaultCollectionName }]),
      ...collections.map(({ id, name }) => ({ value: id, label: name })),
      { value: newCollection, label: "New collection…", divider: true },
    ],
    note: collectionNote({
      fresh: fresh.length,
      total: entries.length,
      collection,
      name,
      nameMissing: choice === newCollection && !named.success,
    }),
    /** Saves the tracks it doesn't have yet, resolving whether they were saved. */
    async save() {
      const tracks = fresh.map((entry) => ({ entry }));
      if (choice === newCollection)
        return (await createCollection(named.data ?? "", tracks)) !== undefined;
      return addTracks(collection?.id, tracks);
    },
  };
}

/** Adding to the session: the choice, and why it can't be made or what it leaves out. */
function SessionChoice({
  checked,
  disabled,
  why,
  note,
  onChange,
}: {
  checked: boolean;
  disabled: boolean;
  /** Why the session can't take tracks, when it can't. */
  why: string | undefined;
  note: Note;
  onChange: (checked: boolean) => void;
}) {
  return (
    <>
      <CheckboxField
        label="Add to the current session"
        checked={checked}
        disabled={disabled}
        onChange={onChange}
      />
      {why ? (
        <Typography variant="body2" color="text.secondary">
          {why}
        </Typography>
      ) : (
        <NoteText note={note} />
      )}
    </>
  );
}

/** Saving to a collection: the choice, which collection, a new one's name, and its note. */
function CollectionChoice({
  checked,
  available,
  signedOut,
  busy,
  picked,
  note,
  onChange,
}: {
  checked: boolean;
  available: boolean;
  signedOut: boolean;
  busy: boolean;
  picked: ReturnType<typeof useCollectionChoice>;
  note: Note;
  onChange: (checked: boolean) => void;
}) {
  return (
    <>
      <Box sx={{ display: "flex", alignItems: "center", gap: 1.5, flexWrap: "wrap" }}>
        <CheckboxField
          label="Save to a collection"
          checked={checked}
          disabled={!available || busy}
          onChange={onChange}
        />
        {available && (
          <SelectField
            label="Collection"
            value={picked.choice}
            disabled={!checked || busy}
            fullWidth={false}
            sx={{ minWidth: 240 }}
            options={picked.options}
            onChange={picked.setChoice}
          />
        )}
        {checked && picked.choice === newCollection && (
          <TextField
            size="small"
            label="New collection's name"
            value={picked.newName}
            disabled={busy}
            onChange={(event) => picked.setNewName(event.target.value)}
          />
        )}
      </Box>
      {signedOut ? (
        <Typography variant="body2" color="text.secondary">
          Sign in to save tracks to a collection.
        </Typography>
      ) : (
        checked && <NoteText note={note} />
      )}
    </>
  );
}

/** Why the session can't take tracks, if it can't: none is open, or an agent has control. */
function sessionUnavailable(session: OpenSession | undefined, locked: boolean | undefined) {
  if (!session) return "Open a session to add tracks to it.";
  if (locked) return "An agent has control of the session, so it stays as it is.";
  return undefined;
}

/**
 * Adding the tracks to the open session, chosen first when it's the target: whether it can and
 * will, what it would add and leave out, and adding them.
 */
function useSessionChoice(
  session: OpenSession | undefined,
  target: AddTracksTarget,
  tracks: readonly ResolvedTrack[],
  entries: readonly TrackEntry[],
  offerOpen: boolean,
) {
  const sessionTracks = useSessionTracks(session, false, { offerOpen });
  const [wanted, setWanted] = useState(target.kind === "session");
  const rows = tracks.map(({ track }, index) =>
    trackRow({ id: track.base.id, entry: entries[index] }),
  );
  const unavailable = sessionUnavailable(session, sessionTracks?.locked);
  const sending = wanted && !unavailable;
  const plan = sending ? sessionTracks?.planAdd(rows) : undefined;
  return {
    sending,
    setWanted,
    unavailable,
    note: sending ? sessionNote(plan) : {},
    /** How many tracks it would add, leaving out the files it shows. */
    adding: plan?.adding ?? 0,
    /** Adds the tracks, returning whether it did, as an agent can take control just before. */
    add: () => sessionTracks?.add(rows) ?? false,
  };
}

/** A destination's note once `count` tracks go somewhere: having them all is a problem at none. */
const settledNote = (note: Note, count: number): Note =>
  note.hasAll !== undefined && count === 0 ? { problem: note.hasAll } : note;

/**
 * The last step: the tracks ready to add, and where they go. The session and a collection can
 * each be chosen, as the dialog's target first suggests. A track whose file the session or the
 * collection already has is left out there, and each says whether it has room.
 */
export function AddTracksDestination({
  tracks,
  left,
  target,
  session,
  offerOpen,
  onBack,
  onClose,
}: AddTracksDestinationProps) {
  const status = useCollections((state) => state.status);
  const [toCollection, setToCollection] = useState(target.kind === "collection");
  // The notes as they were when adding began, as each destination then has the tracks.
  const [adding, setAdding] = useState<{ session: Note; collection: Note }>();
  const [error, setError] = useState<string>();
  const entries = tracks.map(({ track }) => entryFromTrack(track));
  const toSession = useSessionChoice(session, target, tracks, entries, offerOpen);
  const picked = useCollectionChoice(target, entries);
  const saving = toCollection && status === "ready";
  // The tracks that go somewhere, as each destination leaves out the files it has.
  const count = Math.max(toSession.adding, saving ? picked.fresh : 0);
  const notes = adding ?? {
    session: settledNote(toSession.note, count),
    collection: saving ? settledNote(picked.note, count) : {},
  };
  const blocked =
    count === 0 || notes.session.problem !== undefined || notes.collection.problem !== undefined;

  async function add() {
    setAdding(notes);
    setError(undefined);
    // Before the collection, so a session that can't take them leaves every choice to make again.
    if (toSession.adding > 0 && !toSession.add()) {
      setAdding(undefined);
      setError("The tracks couldn't be added to the session, so nothing was added.");
      return;
    }
    if (saving && picked.fresh > 0 && !(await picked.save())) {
      setAdding(undefined);
      setError(
        `The tracks couldn't be saved to ${picked.name}.${toSession.sending ? " The session has them; adding again leaves those out." : ""}`,
      );
      return;
    }
    onClose();
  }

  return (
    <ModalDialogLayout
      title="Add custom tracks"
      actions={
        <>
          <Button onClick={onBack} disabled={adding !== undefined} sx={{ mr: "auto" }}>
            Back to table
          </Button>
          <Button variant="neutral" onClick={onClose} disabled={adding !== undefined}>
            Cancel
          </Button>
          <Button
            variant="primary"
            disabled={adding !== undefined || blocked}
            onClick={() => void add()}
          >
            {adding ? "Adding…" : `Add ${count} ${plural(count, "track", "tracks")}`}
          </Button>
        </>
      }
    >
      <Typography variant="body2" color="text.secondary">
        Check the tracks you&apos;re about to add, then choose where they go.
        {left > 0 &&
          ` ${left} ${plural(left, "track isn't", "tracks aren't")} ready, so ${plural(left, "it stays", "they stay")} out; go back to fix ${plural(left, "it", "them")}.`}
      </Typography>
      <TrackList tracks={tracks} />
      <Box sx={{ display: "flex", flexDirection: "column", gap: 1 }}>
        <SessionChoice
          checked={toSession.sending}
          disabled={toSession.unavailable !== undefined || adding !== undefined}
          why={toSession.unavailable}
          note={notes.session}
          onChange={toSession.setWanted}
        />
        <CollectionChoice
          checked={saving}
          available={status === "ready"}
          signedOut={status === "signed-out"}
          busy={adding !== undefined}
          picked={picked}
          note={notes.collection}
          onChange={setToCollection}
        />
      </Box>
      {error && <InlineAlert severity="error">{error}</InlineAlert>}
    </ModalDialogLayout>
  );
}
