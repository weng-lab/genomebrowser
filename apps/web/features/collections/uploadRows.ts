import {
  builtInTrackFields,
  metadataFromRows,
  metadataRows,
  type TrackMetadata,
  type TrackMetadataRow,
} from "@weng-lab/genomebrowser";
import type { ParsedTrack } from "../browser/customTracks";
import {
  createTrack,
  defaultChannelColors,
  defaultColor,
  requestDisplay,
  requestFiles,
  leastHeight,
  requestHeight,
  requestProblem,
  requestTitle,
  requestType,
  typeDisplays,
  type CheckedFiles,
  type Failure,
  type LibraryTrackMatch,
  type RequestFile,
  type ResolvedTrack,
  type TrackRequest,
} from "../browser/urlTracks";
import {
  trackFileNameSchema,
  urlTrackTypeLabels,
  type BigBedPreset,
  type ChannelColors,
  type MethylCChannel,
  type TrackFiles,
  type UrlTrackType,
} from "../browser/urlTrackTypes";

/**
 * One track being added: what was pasted for it, as edited since, and how checking its files
 * went. `check.key` names the files it checked, so a check stands until they change.
 *
 * `fields` are the metadata editor's rows, once it has been used. They can hold what metadata
 * can't, such as a field without a value yet, which keeps the row from being added; until that's
 * fixed, the request keeps the metadata it had.
 */
export type UploadRow = {
  id: string;
  request: TrackRequest;
  check: RowCheck;
  fields?: readonly TrackMetadataRow[];
};

export type RowCheck =
  | { key: string; state: "checking" }
  | { key: string; state: "ready"; files: CheckedFiles }
  | { key: string; state: "failed"; failure: Failure };

/** How a row stands, as the table shows it. */
export type RowStatus =
  | { kind: "checking" }
  | { kind: "ready" }
  | {
      kind: "error";
      code: string;
      message: string;
      file?: RequestFile;
      /** The Library's own track, for a file that can only be added from there. */
      libraryTrack?: LibraryTrackMatch;
    };

/**
 * The choices a request makes that its files hold or depend on, which a check reads, as one
 * string that changes only when they do. `keyRequest` reads it back.
 */
export function filesKey({ url, files = {}, type, bedSchema }: TrackRequest) {
  const named = Object.fromEntries(
    trackFileNameSchema.options.flatMap((name) =>
      files[name] === undefined ? [] : [[name, files[name]]],
    ),
  );
  const checked: TrackRequest = { url, type, bedSchema };
  if (Object.keys(named).length > 0) checked.files = named;
  return JSON.stringify(checked);
}

/** The part of a request that `filesKey` names, which checking its files reads. */
export function keyRequest(key: string): TrackRequest {
  return JSON.parse(key) as TrackRequest;
}

/** Rows for tracks read from pasted text, in order, each waiting for its check. */
export function uploadRows(tracks: readonly ParsedTrack[]): UploadRow[] {
  return tracks.map(({ request }) => ({
    id: crypto.randomUUID(),
    request,
    check: { key: filesKey(request), state: "checking" },
  }));
}

/** What a row's type is: the one its files were checked as, or else the one its request names. */
export function rowType({ request, check }: UploadRow): UrlTrackType | undefined {
  if (check.state === "ready" && check.key === filesKey(request)) return check.files.type;
  return requestType(request);
}

/** A row's status: checking, ready, or why it can't be added. */
export function rowStatus(row: UploadRow, assembly: string): RowStatus {
  const { request, check } = row;
  // Problems found without reading the files show at once, even while a check runs.
  const named = requestFiles(request, assembly);
  if (!named.ok) return failedStatus(named);
  const problem = requestProblem(request, named.type);
  if (problem) return failedStatus(problem);
  const checked = check.key === filesKey(request) ? check : undefined;
  if (checked?.state === "failed") return failedStatus(checked.failure);
  const metadata = metadataFromRows(row.fields ?? []);
  if (!metadata.ok)
    return { kind: "error", code: invalidMetadata, message: metadata.problems[0].message };
  return { kind: checked?.state === "ready" ? "ready" : "checking" };
}

/** The status code of a row whose metadata editor holds a field that can't be stored. */
export const invalidMetadata = "INVALID_METADATA";

const failedStatus = ({ code, error, file, libraryTrack }: Failure): RowStatus => ({
  kind: "error",
  code,
  message: error,
  ...(file && { file }),
  ...(libraryTrack && { libraryTrack }),
});

/** The title a row shows: its own, or the one its files give it. */
export function rowTitle(row: UploadRow): string {
  const { request, check } = row;
  if (request.title?.trim()) return request.title;
  if (check.state === "ready") return check.files.fileTitle;
  return requestTitle(request) ?? "Untitled track";
}

/** The color a row's track gets, or undefined when its type draws in colors of its own. */
export function rowColor(row: UploadRow): string | undefined {
  const type = rowType(row);
  if (type === undefined || type === "methylc") return undefined;
  return row.request.color ?? defaultColor(type);
}

const channelColors = defaultChannelColors();

/** A methylC row's color for each channel, its own or the channel's; undefined for other types. */
export function rowColors(row: UploadRow): Record<MethylCChannel, string> | undefined {
  if (rowType(row) !== "methylc") return undefined;
  return { ...channelColors, ...row.request.colors };
}

/**
 * A row's track's height in pixels, and the least its type takes; both undefined while its type
 * isn't known, or for a type that sizes itself, as BAM does.
 */
export function rowHeights(row: UploadRow) {
  const type = rowType(row);
  if (type === undefined) return { height: undefined, leastHeight: undefined };
  return { height: requestHeight(row.request, type), leastHeight: leastHeight(type) };
}

/** The display a row's track shows, and those its type has, default first. */
export function rowDisplays(row: UploadRow) {
  const type = rowType(row);
  if (type === undefined) return { display: undefined, displays: [] as readonly string[] };
  return { display: requestDisplay(row.request, type), displays: typeDisplays(type) };
}

/** What the Source column shows for a row: its main file's URL, or how many files it names. */
export function rowSource({ request }: UploadRow): string {
  const count = Object.keys(request.files ?? {}).length + (request.url === undefined ? 0 : 1);
  if (request.url !== undefined && count === 1) return request.url;
  return count === 1 ? Object.values(request.files ?? {})[0] : `${count} files`;
}

/** The type's label, or that it isn't known yet. */
export function typeLabel(type: UrlTrackType | undefined) {
  return type === undefined ? "Choose a type" : urlTrackTypeLabels[type];
}

/** A change to rows, from a cell, the bulk bar, or a row's panel. */
export type RowEdit = {
  title?: string;
  /** Undefined infers the type from the files again. */
  type?: UrlTrackType | undefined;
  display?: string;
  /** Undefined gives the type's color. */
  color?: string | undefined;
  /** MethylC's colors by channel. Undefined gives each channel its own. */
  colors?: ChannelColors | undefined;
  /** In pixels. Undefined gives the type's height. */
  height?: number | undefined;
  /** Fields to set, or to remove with undefined. */
  metadata?: Record<string, TrackMetadata[string] | undefined>;
  url?: string | undefined;
  /** Files to set by name, or to remove with undefined. */
  files?: { [Name in keyof TrackFiles]?: TrackFiles[Name] | undefined };
  bedSchema?: BigBedPreset | undefined;
};

/**
 * A request with an edit applied. An empty title follows the files again; a type or BED columns
 * set to undefined leave the choice to the files. Named files and metadata fields merge in, and
 * undefined removes one. Choices that change the files make the row check them again.
 */
export function editRequest(request: TrackRequest, edit: RowEdit): TrackRequest {
  const { metadata: fields, ...rest } = edit;
  const next: TrackRequest = { ...request };
  for (const [key, value] of Object.entries(rest) as [keyof TrackRequest, unknown][]) {
    const cleared = value === undefined || (typeof value === "string" && value.trim() === "");
    if (cleared) delete next[key];
    else Object.assign(next, { [key]: value });
  }
  if ("files" in edit) {
    const files = Object.fromEntries(
      Object.entries({ ...request.files, ...edit.files }).filter(
        ([, url]) => url !== undefined && url !== "",
      ),
    );
    if (Object.keys(files).length > 0) next.files = files;
    else delete next.files;
  }
  if ("display" in edit) delete next.visibility;
  if (fields) next.metadata = mergeMetadata(request.metadata, fields);
  if (next.metadata && Object.keys(next.metadata).length === 0) delete next.metadata;
  return next;
}

/** A row with an edit applied to its request, and to the metadata editor's rows, if it has any. */
export function editRow(row: UploadRow, edit: RowEdit): UploadRow {
  const next = { ...row, request: editRequest(row.request, edit) };
  if (!row.fields || !edit.metadata) return next;
  let fields = [...row.fields];
  for (const [name, value] of Object.entries(edit.metadata)) {
    const index = fieldIndex(fields, name);
    const [changed] = value === undefined ? [] : metadataRows({ [name]: value });
    if (index === -1) fields = changed ? [...fields, changed] : fields;
    else if (changed) fields[index] = { ...changed, key: fields[index].key };
    else fields.splice(index, 1);
  }
  return setFields(next, fields);
}

/** The editor row for a field as the track stores it, or else one given its name. */
function fieldIndex(fields: readonly TrackMetadataRow[], name: string) {
  const stored = fields.findIndex((field) => field.stored?.name === name);
  return stored === -1 ? fields.findIndex((field) => field.name === name) : stored;
}

/**
 * A row with the metadata editor's rows, which become its metadata once every one of them can be
 * stored.
 */
export function setFields(row: UploadRow, fields: readonly TrackMetadataRow[]): UploadRow {
  const result = metadataFromRows(fields);
  if (!result.ok) return { ...row, fields };
  const { metadata } = result;
  const { metadata: _, ...request } = row.request;
  return {
    ...row,
    request: Object.keys(metadata).length > 0 ? { ...request, metadata } : request,
    fields: fields.map((field) => ({
      ...field,
      stored: Object.hasOwn(metadata, field.name)
        ? { name: field.name, value: metadata[field.name] }
        : undefined,
    })),
  };
}

function mergeMetadata(
  metadata: TrackMetadata = {},
  fields: Record<string, TrackMetadata[string] | undefined>,
): TrackMetadata {
  const merged = { ...metadata };
  for (const [name, value] of Object.entries(fields)) {
    if (value === undefined) delete merged[name];
    else merged[name] = value;
  }
  return merged;
}

/** A row with a metadata field renamed, in its request and in the metadata editor's rows. */
export function renameRowField(row: UploadRow, from: string, to: string): UploadRow {
  const next = { ...row, request: renameField(row.request, from, to) };
  if (!row.fields) return next;
  const renamed = row.fields.map((field) => ({
    ...field,
    name: field.name === from ? to : field.name,
    ...(field.stored?.name === from && { stored: { ...field.stored, name: to } }),
  }));
  return setFields(next, renamed);
}

/** Each request with a metadata field renamed, keeping its place among the others. */
export function renameField(request: TrackRequest, from: string, to: string): TrackRequest {
  const metadata = request.metadata;
  if (!metadata || !Object.hasOwn(metadata, from)) return request;
  return {
    ...request,
    metadata: Object.fromEntries(
      Object.entries(metadata).map(([name, value]) => [name === from ? to : name, value]),
    ),
  };
}

/**
 * The tracks the ready rows make, in order, each with a new ID, leaving out rows that aren't
 * ready.
 */
export function readyTracks(rows: readonly UploadRow[], assembly: string): ResolvedTrack[] {
  return rows.flatMap((row) => {
    if (rowStatus(row, assembly).kind !== "ready" || row.check.state !== "ready") return [];
    const made = createTrack(row.request, row.check.files);
    return made.ok ? [made] : [];
  });
}

/** How a metadata field's typed values are read: as text, numbers, or true or false. */
export type FieldKind = "text" | "number" | "boolean";

/** A metadata field the table has a column for. */
export type TableField = { name: string; kind: FieldKind };

/**
 * The fields the rows use, in the order they first use them, each read as the kind chosen when
 * it was added or as its values are, then fields added with no values yet.
 */
export function tableFields(
  rows: readonly UploadRow[],
  added: readonly TableField[],
): TableField[] {
  const values = new Map<string, (string | number | boolean)[]>();
  for (const { request } of rows)
    for (const [name, value] of Object.entries(request.metadata ?? {})) {
      if (value === null) continue;
      values.set(name, [...(values.get(name) ?? []), value]);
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
export const reservedField = (name: string) => reservedNames.has(name);

/** Why a field can't be named `name` beside `fields`, or undefined when it can. */
export function fieldNameProblem(name: string, fields: readonly TableField[]) {
  const trimmed = name.trim();
  if (trimmed === "") return "Enter a name.";
  if (trimmed.length > 100) return "Use at most 100 characters.";
  if (reservedField(trimmed)) return `"${trimmed}" is reserved for the track's own value.`;
  if (fields.some((field) => field.name === trimmed)) return `There's already a ${trimmed} field.`;
  return undefined;
}
