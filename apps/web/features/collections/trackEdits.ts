import type {
  AnyTrackInstance,
  TrackMetadata,
  TrackMutationResult,
  TrackUpdate,
} from "@weng-lab/genomebrowser";
import { rowCountFromTrackHeight } from "@weng-lab/genomebrowser-tracks/shared";
import {
  defaultColor,
  defaultHeight,
  defaultRows,
  hasSetting,
  minimumHeight,
  takesHeight,
  trackModule,
  typeDisplays,
} from "../browser/trackModules";
import { layersSignals } from "../browser/trackUrls";
import {
  createTrack,
  typesToSwap,
  type CheckedFiles,
  type TrackRequest,
} from "../browser/urlTracks";
import type {
  BigBedPreset,
  ChannelColors,
  MethylCChannel,
  TrackFiles,
  UrlTrackType,
} from "../browser/urlTrackTypes";
import type { TrackEntry } from "./schema";
import { entryFromTrack } from "./trackEntry";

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

/** Metadata with fields set, or removed with undefined. */
export function mergeMetadata(
  metadata: TrackMetadata = {},
  fields: NonNullable<RowEdit["metadata"]>,
): TrackMetadata {
  const merged = { ...metadata };
  for (const [name, value] of Object.entries(fields)) {
    if (value === undefined) delete merged[name];
    else merged[name] = value;
  }
  return merged;
}

/** What a settings form changes on a track. */
export type SettingsUpdate = TrackUpdate<Record<string, unknown>>;

const rowHeightOf = ({ config: { rowHeight } }: TrackEntry) =>
  typeof rowHeight === "number" ? rowHeight : undefined;

/** The rows a track lays its features out in, for a type whose rows grow with its height. */
function rowsOf(entry: TrackEntry) {
  const rowHeight = rowHeightOf(entry);
  return rowHeight === undefined
    ? defaultRows(entry.type)
    : rowCountFromTrackHeight(entry.base.height, rowHeight);
}

/** The displays an entry's type has, default first. */
export const entryDisplays = ({ type }: TrackEntry): readonly string[] =>
  trackModule(type) ? typeDisplays(type) : [];

/**
 * An entry's height in pixels, and the least it can be; both undefined for a type that sizes
 * itself, as BAM does.
 */
export function entryHeights(entry: TrackEntry) {
  if (!trackModule(entry.type) || !takesHeight(entry.type))
    return { height: undefined, leastHeight: undefined };
  return { height: entry.base.height, leastHeight: rowsOf(entry) ?? minimumHeight };
}

/**
 * An entry's color; undefined for methylC, whose channels each have one of their own, and for a
 * BigWig that layers several signals, which do too.
 */
export const entryColor = ({ type, base, config }: TrackEntry) =>
  type === "methylc" || layersSignals(config) ? undefined : base.color;

/** A methylC entry's color for each channel; undefined for other types. */
export const entryColors = ({ type, config }: TrackEntry) =>
  type === "methylc" ? (config.colors as Record<MethylCChannel, string>) : undefined;

/**
 * A saved track with an edit from the table applied. What a saved track can't be without stays:
 * an emptied title keeps the one it had, and a height below the least the track takes becomes
 * that. An emptied color or height goes back to its type's.
 */
export function editEntry(entry: TrackEntry, edit: RowEdit): TrackEntry {
  const base = { ...entry.base };
  let config = entry.config;
  if (edit.title?.trim()) base.title = edit.title.trim();
  if (edit.display !== undefined && entryDisplays(entry).includes(edit.display))
    base.display = edit.display;
  if ("color" in edit) base.color = edit.color ?? defaultColor(entry.type);
  if (edit.colors && entry.type === "methylc")
    config = { ...config, colors: { ...entryColors(entry), ...edit.colors } };
  const { leastHeight: least } = entryHeights(entry);
  if ("height" in edit && least !== undefined) {
    base.height = Math.max(least, edit.height ?? defaultHeight(entry.type));
    // Rows keep their count as the height changes, as the type's settings keep them.
    const rows = rowsOf(entry);
    if (rows !== undefined) config = { ...config, rowHeight: base.height / rows };
  }
  const { metadata: current, ...rest } = entry;
  const metadata = edit.metadata ? mergeMetadata(current, edit.metadata) : current;
  return {
    ...rest,
    base,
    config,
    ...(metadata && Object.keys(metadata).length > 0 && { metadata }),
  };
}

/**
 * An entry as the track its type's settings form edits, with any settings it was saved without at
 * their defaults, or undefined when the app can't read it as one of its types.
 */
export function entryTrack(entry: TrackEntry, id: string): AnyTrackInstance | undefined {
  try {
    return trackModule(entry.type)?.validate({
      ...entry,
      base: { ...entry.base, id },
      source: "user",
    });
  } catch {
    return undefined;
  }
}

/** The entry with a settings form's change made to it, or why its type refuses the change. */
export function updateEntry(
  entry: TrackEntry,
  update: SettingsUpdate,
): { entry: TrackEntry; result: TrackMutationResult } {
  const base = { ...entry.base, ...update.base };
  const config = { ...entry.config, ...update.config };
  try {
    trackModule(entry.type)!.validate({
      ...entry,
      base: { ...base, id: "edited" },
      config,
      source: "user",
    });
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    return { entry, result: { ok: false, code: "INVALID_TRACK", error: reason } };
  }
  const { type, metadata } = entry;
  return {
    entry: entryFromTrack({ type, base: { ...base, id: "edited" }, config, metadata }),
    result: { ok: true },
  };
}

// Settings that say which file a track shows and how to read it, which are its own.
const fileSettings = new Set([
  "url",
  "indexUrl",
  "sequenceUrl",
  "twoBitUrl",
  "urls",
  "sources",
  "datasets",
  "dataset",
  "submissionUrl",
  "originalSourceUrl",
  "bedSchema",
]);

// Settings that hold others, each of which a form edits on its own but sends with the rest of
// its group. Other objects, such as a y-axis range, are one setting.
const settingGroups = new Set([
  "alignments",
  "colors",
  "coverage",
  "filters",
  "junctions",
  "strandColors",
]);

/**
 * What a settings form's change to one track makes to another of its type, when both change
 * together: the settings changed, as set on the first. A track's title and files are its own, and
 * of a group of settings, such as a BAM track's coverage, only the ones changed carry over.
 * Undefined when nothing does.
 *
 * `signal` is the exception: a change that sets it stays on its own track whole. It holds the
 * files a BigWig layers and which of them show, so it means nothing on another track. Only a
 * choice of signals and Restore signal defaults set it, and the defaults restored, such as the
 * color, are that track's own too. `TrackSettingsForm` tells the user so.
 */
export function updateForOther(
  edited: TrackEntry,
  update: SettingsUpdate,
  other: TrackEntry,
): SettingsUpdate | undefined {
  if (update.config && Object.hasOwn(update.config, "signal")) return undefined;
  const { title: _title, ...base } = update.base ?? {};
  const config: Record<string, unknown> = {};
  for (const [name, value] of Object.entries(update.config ?? {})) {
    if (fileSettings.has(name)) continue;
    if (!settingGroups.has(name)) {
      config[name] = value;
      continue;
    }
    const before = edited.config[name] as Record<string, unknown> | undefined;
    const changed = Object.entries(value as Record<string, unknown>).filter(
      ([setting, set]) => JSON.stringify(set) !== JSON.stringify(before?.[setting]),
    );
    if (changed.length > 0)
      config[name] = { ...(other.config[name] as object), ...Object.fromEntries(changed) };
  }
  if (Object.keys(base).length === 0 && Object.keys(config).length === 0) return undefined;
  return { base, config };
}

/**
 * The types an entry can change to, its own among them, or none when its type is fixed: see
 * `typesToSwap`. A BigWig that layers several signals is fixed too, as no other type draws them.
 */
export const entryTypes = ({ type, config }: TrackEntry): readonly UrlTrackType[] =>
  layersSignals(config) ? [] : typesToSwap(type);

/** What checking a saved track's file for another type reads. */
export const switchRequest = (entry: TrackEntry, type: UrlTrackType): TrackRequest => ({
  url: entry.config.url as string,
  type,
});

/**
 * A saved track shown as another type its file can be, once `files` are checked for it. It keeps
 * its title, color, height, and metadata, every setting the new type has too, and its display if
 * the new type has that one. What only the new type has is as `earlier` had it, the track when it
 * last was that type, if it showed the same file, or else as the type starts.
 */
export function switchEntry(
  entry: TrackEntry,
  files: CheckedFiles,
  earlier: TrackEntry | undefined,
): TrackEntry {
  const { title, color, height, display } = entry.base;
  const made = createTrack({ title, color }, files);
  if (!made.ok) throw new Error(made.error);
  const { type, base, config } =
    earlier?.type === files.type && earlier.config.url === entry.config.url
      ? earlier
      : entryFromTrack(made.track);
  const settings = Object.entries(config).filter(([name]) => !hasSetting(entry.type, name));
  const kept = Object.entries(entry.config).filter(([name]) => hasSetting(type, name));
  return {
    type,
    base: {
      title,
      color,
      height,
      display: typeDisplays(type).includes(display) ? display : base.display,
    },
    config: Object.fromEntries([...settings, ...kept]),
    ...(entry.metadata && { metadata: entry.metadata }),
  };
}
