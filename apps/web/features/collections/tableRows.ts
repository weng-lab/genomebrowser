import { builtInTrackFields, type TrackMetadata } from "@weng-lab/genomebrowser";
import type { LibraryTrackMatch, RequestFile } from "../browser/urlTracks";
import {
  urlTrackTypeLabels,
  type MethylCChannel,
  type UrlTrackType,
} from "../browser/urlTrackTypes";
import type { RowEdit } from "./trackEdits";
import type { InSession } from "./trackVersions";
import type { TrackRow } from "./views";

/** A track as the table shows it, whichever page it's on. */
export type TrackTableRow = {
  id: string;
  title: string;
  assembly: string;
  /** Its type's name, or undefined until it's known, such as for a URL without a telling extension. */
  type: string | undefined;
  /** The types it can be, its own among them; none when its type is fixed. */
  types: readonly UrlTrackType[];
  /** The type of file it reads, or undefined until its type is known. */
  fileType: string | undefined;
  display: string | undefined;
  /** The displays its type has, default first. */
  displays: readonly string[];
  /** Undefined for methylC, whose channels each have one of their own. */
  color: string | undefined;
  /** MethylC's color for each channel; undefined for other types. */
  colors: Readonly<Record<MethylCChannel, string>> | undefined;
  /** In pixels; undefined while the type isn't known, or for a type that sizes itself, as BAM. */
  height: number | undefined;
  /** The least height the track takes, in pixels. */
  leastHeight: number | undefined;
  metadata: TrackMetadata;
  /** Its main file's URL, or how many files it reads. */
  source: string;
  status: RowStatus;
  /** How the open session stands with it, when a session is open. */
  inSession?: InSession;
  /** The collection's or the Library's track it shows, for a track that's saved. */
  track?: TrackRow;
};

/** How a row stands, as the table shows it. */
export type RowStatus =
  | { kind: "checking" }
  /** Checked, and ready to add. */
  | { kind: "ready" }
  /** An edit is on its way to the server. */
  | { kind: "saving" }
  /** Saved as it shows. */
  | { kind: "saved" }
  | {
      kind: "error";
      code: string;
      message: string;
      file?: RequestFile;
      /** The Library's own track, for a file that can only be added from there. */
      libraryTrack?: LibraryTrackMatch;
    };

/** How a metadata field's typed values are read: as text, numbers, or true or false. */
export type FieldKind = "text" | "number" | "boolean";

/** A metadata field the table has a column for. */
export type TableField = { name: string; kind: FieldKind };

/**
 * The fields the tracks use, in the order they first use them, each read as the kind chosen when
 * it was added or as its values are, then fields added with no values yet.
 */
export function tableFields(
  tracks: readonly { metadata?: TrackMetadata }[],
  added: readonly TableField[] = [],
): TableField[] {
  const values = new Map<string, (string | number | boolean)[]>();
  for (const { metadata = {} } of tracks)
    for (const [name, value] of Object.entries(metadata)) {
      if (value === null) continue;
      const list = values.get(name);
      if (list) list.push(value);
      else values.set(name, [value]);
    }
  const chosen = new Map(added.map(({ name, kind }) => [name, kind]));
  const fields = [...values].map(([name, list]) => ({
    name,
    kind: chosen.get(name) ?? fieldKind(list),
  }));
  return [...fields, ...added.filter(({ name }) => !values.has(name))];
}

function fieldKind(values: readonly (string | number | boolean)[]): FieldKind {
  if (values.length > 0 && values.every((value) => typeof value === "number")) return "number";
  if (values.length > 0 && values.every((value) => typeof value === "boolean")) return "boolean";
  return "text";
}

// Names a field can't have: the track's own, and one that would replace an object's prototype.
const reservedNames = new Set<string>([...builtInTrackFields, "__proto__"]);

/** Whether a name is the track's own, which no metadata field can have. */
export const reservedField = (name: string) =>
  reservedNames.has(name) || name.toLowerCase() === "assembly";

/** Why a field can't be named `name` beside `fields`, or undefined when it can. */
export function fieldNameProblem(name: string, fields: readonly TableField[]) {
  const trimmed = name.trim();
  if (trimmed === "") return "Enter a name.";
  if (trimmed.length > 100) return "Use at most 100 characters.";
  if (reservedField(trimmed)) return `"${trimmed}" is reserved for the track's own value.`;
  if (fields.some((field) => field.name === trimmed))
    return `There's already a field named ${trimmed}.`;
  return undefined;
}

/** Metadata with a field renamed, in its place among the others, or as it is without the field. */
export function renameField(metadata: TrackMetadata, from: string, to: string): TrackMetadata {
  if (!Object.hasOwn(metadata, from)) return metadata;
  return Object.fromEntries(
    Object.entries(metadata).map(([name, value]) => [name === from ? to : name, value]),
  );
}

/**
 * A metadata value typed or pasted into a cell, read for its field's kind: numbers, true or
 * false, or text. Undefined, for an empty cell or a value its kind can't read, removes the field.
 */
export function cellValue(value: unknown, kind: FieldKind): TrackMetadata[string] | undefined {
  const text =
    typeof value === "string"
      ? value.trim()
      : typeof value === "number" || typeof value === "boolean"
        ? String(value)
        : "";
  if (text === "") return undefined;
  if (kind === "boolean") return typeof value === "boolean" ? value : text.toLowerCase() === "true";
  if (kind === "number") {
    const number = typeof value === "number" ? value : Number(text);
    return Number.isFinite(number) ? number : undefined;
  }
  return text;
}

/**
 * What a cell edit, or a paste, changed on a row, as an edit of its track. A metadata cell left
 * empty removes its field, whatever its kind. A field not edited stays as it is, even with a value
 * its column's kind can't read, as a row's panel can give it.
 */
export function cellEdit(
  next: TrackTableRow,
  previous: TrackTableRow,
  fields: readonly TableField[],
) {
  const edit: RowEdit = {};
  if (next.title !== previous.title) edit.title = typeof next.title === "string" ? next.title : "";
  if (next.type !== previous.type) {
    const type = previous.types.find((each) => urlTrackTypeLabels[each] === next.type);
    if (type || !next.type) edit.type = type;
  }
  if (next.display !== previous.display && typeof next.display === "string")
    edit.display = next.display;
  if (next.height !== previous.height) {
    const height = cellValue(next.height, "number");
    edit.height = typeof height === "number" ? height : undefined;
  }
  for (const { name, kind } of fields) {
    const before = previous.metadata[name] ?? undefined;
    const typed = next.metadata[name];
    // A text column shows any value as text, so a cell opened and left as it was is no edit.
    if (Object.is(typed ?? undefined, before) || (kind === "text" && typed === String(before)))
      continue;
    const value = cellValue(typed, kind);
    if (Object.is(value, before)) continue;
    edit.metadata = { ...edit.metadata, [name]: value };
  }
  return edit;
}
