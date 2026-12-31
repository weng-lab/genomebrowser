import {
  metadataFromRows,
  metadataRows,
  type TrackMetadataRow,
  type TrackMutationResult,
} from "@weng-lab/genomebrowser";
import type { ParsedTrack } from "../browser/customTracks";
import {
  createTrack,
  defaultChannelColors,
  requestDisplay,
  requestFiles,
  requestHeight,
  requestProblem,
  requestTitle,
  requestType,
  typeFromUrl,
  type CheckedFiles,
  type Failure,
  type ResolvedTrack,
  type TrackRequest,
} from "../browser/urlTracks";
import { defaultColor, hasSetting, leastHeight, typeDisplays } from "../browser/trackModules";
import {
  trackFileNameSchema,
  urlTrackFileTypes,
  urlTrackTypeLabels,
  urlTrackTypeSchema,
  type ChannelColors,
  type MethylCChannel,
  type UrlTrackType,
} from "../browser/urlTrackTypes";
import type { TrackEntry } from "./schema";
import { renameField, type RowStatus, type TrackTableRow } from "./tableRows";
import { mergeMetadata, updateEntry, type RowEdit, type SettingsUpdate } from "./trackEdits";
import { entryFromTrack } from "./trackEntry";

/**
 * One track being added: what was pasted for it, as edited since, and how checking its files
 * went. `check.key` names the files it checked, so a check stands until they change.
 *
 * `fields` are the metadata editor's rows, once it has been used. They can hold what metadata
 * can't, such as a field without a value yet, which keeps the row from being added; until that's
 * fixed, the request keeps the metadata it had.
 *
 * `settings` are the settings changed that a request can't make, such as a y-axis range, by name.
 * A row changed to another type keeps them all, and uses those that type has, so it has the rest
 * again when it's changed back.
 */
export type UploadRow = {
  id: string;
  assembly: string;
  request: TrackRequest;
  check: RowCheck;
  fields?: readonly TrackMetadataRow[];
  settings?: Readonly<Record<string, unknown>>;
};

export type RowCheck =
  | { key: string; state: "checking" }
  | { key: string; state: "ready"; files: CheckedFiles }
  | { key: string; state: "failed"; failure: Failure };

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
export function uploadRows(tracks: readonly ParsedTrack[], urlAssembly: string): UploadRow[] {
  return tracks.map(({ request, assembly }) => ({
    assembly: assembly ?? urlAssembly,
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
export function rowStatus(row: UploadRow): RowStatus {
  const { request, check } = row;
  // Problems found without reading the files show at once, even while a check runs.
  const named = requestFiles(request, row.assembly);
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

/** The type of file a row's URLs name by extension, or undefined when they don't say. */
function namedFileType({ url, files = {} }: TrackRequest) {
  const type = typeFromUrl(url ?? Object.values(files)[0] ?? "");
  return type && urlTrackFileTypes[type];
}

/**
 * The types a row can be: those that read the type of file its URL names, or any when it doesn't
 * say. The type it has is always one of them, as a file can have another type's extension.
 */
export function offeredTypes(row: UploadRow): readonly UrlTrackType[] {
  const fileType = namedFileType(row.request);
  if (!fileType) return urlTrackTypeSchema.options;
  const own = rowType(row);
  return urlTrackTypeSchema.options.filter(
    (type) => type === own || urlTrackFileTypes[type] === fileType,
  );
}

/** The title a row shows: its own, or the one its files give it. */
export function rowTitle(row: UploadRow): string {
  const { request, check } = row;
  if (request.title?.trim()) return request.title;
  if (check.state === "ready") return check.files.fileTitle;
  return requestTitle(request) ?? "Untitled track";
}

/** The color a row's track gets; undefined for methylC, whose channels each have one of their own. */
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

/** A row with a metadata field renamed, in its request and in the metadata editor's rows. */
export function renameRowField(row: UploadRow, from: string, to: string): UploadRow {
  const { metadata } = row.request;
  const next = metadata
    ? { ...row, request: { ...row.request, metadata: renameField(metadata, from, to) } }
    : row;
  if (!row.fields) return next;
  const renamed = row.fields.map((field) => ({
    ...field,
    name: field.name === from ? to : field.name,
    ...(field.stored?.name === from && { stored: { ...field.stored, name: to } }),
  }));
  return setFields(next, renamed);
}

/**
 * The track a row makes, with a new ID, or undefined until its files are checked and while its
 * other choices can't be a track's.
 */
export function rowTrack({ request, check, settings }: UploadRow): ResolvedTrack | undefined {
  if (check.state !== "ready" || check.key !== filesKey(request)) return undefined;
  const { type } = check.files;
  const own = Object.entries(settings ?? {}).filter(([name]) => hasSetting(type, name));
  const made = createTrack(request, check.files, Object.fromEntries(own));
  return made.ok ? made : undefined;
}

/** The track a row makes, as an entry its settings form can edit. */
export function rowEntry(row: UploadRow): TrackEntry | undefined {
  const made = rowTrack(row);
  return made && entryFromTrack(made.track);
}

/** A row with a change from its settings form, or why its type refuses the change. */
export function updateRow(
  row: UploadRow,
  update: SettingsUpdate,
): { row: UploadRow; result: TrackMutationResult } {
  const entry = rowEntry(row);
  if (!entry)
    return {
      row,
      result: {
        ok: false,
        code: "INVALID_TRACK",
        error: "The track's files are still being checked.",
      },
    };
  const { result } = updateEntry(entry, update);
  if (!result.ok) return { row, result };
  // A request holds a methylC track's colors, and a type's rows grow with its height.
  const { colors, rowHeight: _rowHeight, ...settings } = update.config ?? {};
  const edited = editRow(row, {
    ...update.base,
    ...(colors !== undefined && { colors: colors as ChannelColors }),
  });
  if (Object.keys(settings).length === 0) return { row: edited, result };
  return { row: { ...edited, settings: { ...row.settings, ...settings } }, result };
}

/** The tracks the ready rows make, in order, leaving out rows that aren't ready. */
export type ImportedTrack = ResolvedTrack & { assembly: string };

export function readyTracks(rows: readonly UploadRow[]): ImportedTrack[] {
  return rows.flatMap((row) => {
    const track = rowStatus(row).kind === "ready" && rowTrack(row);
    return track ? [{ ...track, assembly: row.assembly }] : [];
  });
}

/** A row as the table shows it. */
export function uploadTableRow(row: UploadRow, status: RowStatus): TrackTableRow {
  const type = rowType(row);
  return {
    id: row.id,
    assembly: row.assembly,
    title: rowTitle(row),
    type: type && urlTrackTypeLabels[type],
    types: offeredTypes(row),
    // As the URL names it, so a type that reads another shows beside it.
    fileType: namedFileType(row.request) ?? (type && urlTrackFileTypes[type]),
    ...rowDisplays(row),
    color: rowColor(row),
    colors: rowColors(row),
    ...rowHeights(row),
    metadata: row.request.metadata ?? {},
    source: rowSource(row),
    status,
  };
}
