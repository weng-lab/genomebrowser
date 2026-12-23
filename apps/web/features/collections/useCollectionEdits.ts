import type { TrackMetadata, TrackMutationResult } from "@weng-lab/genomebrowser";
import { useCallback, useMemo, useRef, useState } from "react";
import { checkRequestFiles, type Failure } from "../browser/urlTracks";
import type { UrlTrackType } from "../browser/urlTrackTypes";
import { createCheckQueue } from "./checkQueue";
import { useCollections } from "./CollectionsProvider";
import type { TrackEditStatus } from "./collectionsStore";
import type { TrackEntry } from "./schema";
import { typeKind } from "./search";
import {
  fieldNameProblem,
  renameField,
  tableFields,
  type FieldKind,
  type RowStatus,
  type TableField,
} from "./tableRows";
import {
  editEntry,
  entryTypes,
  switchEntry,
  switchRequest,
  updateEntry,
  updateForOther,
  type RowEdit,
  type SettingsUpdate,
} from "./trackEdits";
import { byText, type TrackRow } from "./views";

/** A change of a track's type, while its file is checked for the new one or once it's refused. */
type TypeChange = { type: UrlTrackType; failure?: Failure };

/** The entry with other metadata, or none for a record without fields. */
function withMetadata({ metadata: _metadata, ...entry }: TrackEntry, metadata: TrackMetadata) {
  return Object.keys(metadata).length > 0 ? { ...entry, metadata } : entry;
}

/** Tracks a Library-only file can't be: these are saved already, so their files stay as they are. */
const noLibraryTrack = async () => undefined;

/**
 * Editing the tracks of one of the user's collections, in the table's terms: what each edit does
 * to the saved tracks, how each track stands, and the metadata fields, A–Z, with those added here
 * that no track has a value for yet. The store saves edits once they pause, and keeps a refused
 * one on its track.
 *
 * A type changes once the track's file is checked as the new one, and the settings both types have
 * stay. While the table is open, each track keeps those only one of its types has, so changing
 * back brings them back.
 */
export function useCollectionEdits(collectionId: string, tracks: readonly TrackRow[]) {
  const assembly = useCollections((state) => state.assembly);
  const unsaved = useCollections((state) => state.edits);
  const editTracks = useCollections((state) => state.editTracks);
  const retryEdits = useCollections((state) => state.retryEdits);
  const revertEdits = useCollections((state) => state.revertEdits);
  const [added, setAdded] = useState<readonly TableField[]>([]);
  const [typeChanges, setTypeChanges] = useState<ReadonlyMap<string, TypeChange>>(new Map());
  const [queue] = useState(createCheckQueue);
  /**
   * What stops each track's latest check for a type, once another change takes its place. Leaving
   * the collection doesn't: a type chosen just before still saves, and the notice says so.
   */
  const checks = useRef(new Map<string, AbortController>());
  /** Each track as it last was each type it has been here, by track ID and type. */
  const earlier = useRef(new Map<string, Map<string, TrackEntry>>());

  // Saved tracks don't keep the order of their fields.
  const fields = useMemo(
    () =>
      tableFields(
        tracks.map(({ entry }) => entry),
        added,
      ).toSorted((a, b) => byText(a.name, b.name)),
    [tracks, added],
  );

  const showTypeChange = useCallback(
    (id: string, change: TypeChange | undefined) =>
      setTypeChanges((current) => {
        const changes = new Map(current);
        if (change) changes.set(id, change);
        else changes.delete(id);
        return changes;
      }),
    [],
  );

  /** Drop a track's change of type, stopping its check. */
  const dropTypeChange = useCallback(
    (id: string) => {
      checks.current.get(id)?.abort();
      showTypeChange(id, undefined);
    },
    [showTypeChange],
  );

  const changeType = useCallback(
    ({ id, entry }: TrackRow, type: UrlTrackType) => {
      if (!entryTypes(entry).includes(type)) return;
      dropTypeChange(id);
      if (type === entry.type) return;
      showTypeChange(id, { type });
      const controller = new AbortController();
      checks.current.set(id, controller);
      const { signal } = controller;
      const context = { assembly, findTrack: noLibraryTrack };
      queue(
        (signal) => checkRequestFiles(switchRequest(entry, type), { ...context, signal }),
        signal,
      )
        .then((checked) => {
          if (signal.aborted) return;
          if (!checked.ok) {
            showTypeChange(id, { type, failure: checked });
            return;
          }
          editTracks(collectionId, [id], (current) => {
            // Its file or type changed meanwhile, so this says nothing of the track now.
            if (current.type !== entry.type || current.config.url !== entry.config.url)
              return current;
            const types = earlier.current.get(id) ?? new Map<string, TrackEntry>();
            earlier.current.set(id, types.set(current.type, current));
            return switchEntry(current, checked.files, types.get(type));
          });
          showTypeChange(id, undefined);
        })
        // The check failing to run, or the change failing once it has.
        .catch((reason: unknown) => {
          if (signal.aborted) return;
          const error = `The type could not be changed: ${String(reason)}`;
          showTypeChange(id, { type, failure: { ok: false, code: "CHECK_FAILED", error } });
        });
    },
    [assembly, collectionId, editTracks, queue, dropTypeChange, showTypeChange],
  );

  /** Make an edit from a cell or the selection bar. */
  const edit = useCallback(
    (ids: readonly string[], { type, ...change }: RowEdit) => {
      if (Object.keys(change).length > 0)
        editTracks(collectionId, ids, (entry) => editEntry(entry, change));
      if (!type) return;
      const changing = new Set(ids);
      for (const track of tracks) if (changing.has(track.id)) changeType(track, type);
    },
    [collectionId, editTracks, tracks, changeType],
  );

  /**
   * Make a settings form's change to a track, and what of it others of its type take to `others`,
   * unless the type refuses it.
   */
  const update = (id: string, change: SettingsUpdate, others: readonly string[]) => {
    let result: TrackMutationResult = {
      ok: false,
      code: "TRACK_NOT_FOUND",
      error: "This track is no longer in the collection.",
    };
    let edited: TrackEntry | undefined;
    // Each entry in the order named, so the form's own track comes first.
    editTracks(collectionId, [id, ...others], (entry, trackId) => {
      if (trackId === id) {
        const updated = updateEntry(entry, change);
        ({ result } = updated);
        if (result.ok) edited = entry;
        return updated.entry;
      }
      const own = edited && updateForOther(edited, change, entry);
      return own ? updateEntry(entry, own).entry : entry;
    });
    return result;
  };

  const setMetadata = (id: string, metadata: TrackMetadata) =>
    editTracks(collectionId, [id], (entry) => withMetadata(entry, metadata));

  /** Change every track's metadata, whether or not a search shows it. */
  const editAllMetadata = (change: (metadata: TrackMetadata) => TrackMetadata) =>
    editTracks(
      collectionId,
      tracks.map(({ id }) => id),
      (entry) => (entry.metadata ? withMetadata(entry, change(entry.metadata)) : entry),
    );

  function addField(name: string, kind: FieldKind) {
    const problem = fieldNameProblem(name, fields);
    if (!problem) setAdded((current) => [...current, { name, kind }]);
    return problem;
  }

  function renameFields(from: string, to: string) {
    if (from === to) return undefined;
    const problem = fieldNameProblem(to, fields);
    if (problem) return problem;
    editAllMetadata((metadata) => renameField(metadata, from, to));
    setAdded((current) =>
      current.map((field) => (field.name === from ? { ...field, name: to } : field)),
    );
    return undefined;
  }

  function removeField(name: string) {
    editAllMetadata(({ [name]: _removed, ...metadata }) => metadata);
    setAdded((current) => current.filter((field) => field.name !== name));
  }

  /** The tracks with something to save or check, by ID. The rest are saved as they show. */
  const statuses = useMemo(() => {
    const statuses = new Map<string, RowStatus>();
    for (const [id, status] of Object.entries(unsaved)) statuses.set(id, editStatus(status));
    for (const [id, { type, failure }] of typeChanges) {
      if (statuses.get(id)?.kind === "error") continue;
      statuses.set(
        id,
        failure
          ? {
              kind: "error",
              code: "TYPE_NOT_CHANGED",
              message: `This track’s file can’t show as ${typeKind(type).kind}. ${failure.error}`,
            }
          : { kind: "checking" },
      );
    }
    return statuses;
  }, [unsaved, typeChanges]);

  /** Save refused edits again, and check refused types again. */
  function retry(ids: readonly string[]) {
    // oxlint-disable-next-line typescript/no-floating-promises -- Collections operations report failures in the notice and always resolve.
    void retryEdits(ids);
    const retrying = new Set(ids);
    for (const track of tracks) {
      const change = retrying.has(track.id) ? typeChanges.get(track.id) : undefined;
      if (change?.failure) changeType(track, change.type);
    }
  }

  /** Drop refused edits and types, showing the tracks as they're saved. */
  function revert(ids: readonly string[]) {
    revertEdits(ids);
    for (const id of ids) if (typeChanges.get(id)?.failure) dropTypeChange(id);
  }

  return {
    fields,
    statuses,
    /** The type each track is changing to, or was refused, by track ID. */
    typeChanges,
    edit,
    update,
    setMetadata,
    addField,
    renameField: renameFields,
    removeField,
    retry,
    revert,
  };
}

const editStatus = (status: TrackEditStatus): RowStatus =>
  status.state === "saving"
    ? { kind: "saving" }
    : { kind: "error", code: "NOT_SAVED", message: status.message };
