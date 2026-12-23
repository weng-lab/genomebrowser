import type { AnyTrackInstance, TrackMetadata, TrackStoreInstance } from "@weng-lab/genomebrowser";
import { bamModule, checkBamFiles } from "@weng-lab/genomebrowser-tracks/bam";
import { bigBedModule, checkBigBedFiles } from "@weng-lab/genomebrowser-tracks/bigbed";
import { bigWigModule, checkBigWigFiles } from "@weng-lab/genomebrowser-tracks/bigwig";
import { ccreBigBedModule, checkCcreBigBedFiles } from "@weng-lab/genomebrowser-tracks/ccre";
import { checkDynseqFiles, dynseqModule } from "@weng-lab/genomebrowser-tracks/dynseq";
import { checkGeneFiles, geneModule } from "@weng-lab/genomebrowser-tracks/gene";
import {
  checkMethylCFiles,
  methylCModule,
  type MethylCUrls,
} from "@weng-lab/genomebrowser-tracks/methylc";
import {
  TrackFileError,
  rowCountFromTrackHeight,
  rowHeightFromTrackHeight,
} from "@weng-lab/genomebrowser-tracks/shared";
import { isHexColor } from "../../platform/color";
import { trackLimitError } from "./limits";
import { maxTrackMetadataBytes, metadataBytes } from "./trackMetadata";
import {
  bigBedPresetSchema,
  methylCChannelSchema,
  methylCFileChannels,
  trackFileLabels,
  typeFiles,
  urlTrackTypeLabels,
  urlTrackTypeSchema,
  type BigBedPreset,
  type ChannelColors,
  type MethylCChannel,
  type TrackFileName,
  type TrackFiles,
  type TrackVisibility,
  type UrlTrackType,
} from "./urlTrackTypes";

/** Files by URL to add as a track, and the choices that the URLs alone cannot make. */
export type TrackRequest = {
  /**
   * The main file's URL, which every type has but methylC. Its extension can name the type: a
   * BigWig, BigBed, or BAM file.
   */
  url?: string;
  /**
   * The type's other files, by name: a BAM file's BAI `index`, which defaults to the BAM URL with
   * `.bai` added to its path; a `twoBit` reference sequence, which dynseq needs and defaults to
   * the assembly's, and BAM may have; and methylC's files, at least one of `cpgPlus`, `cpgMinus`,
   * `chgPlus`, `chgMinus`, `chhPlus`, `chhMinus`, `depthPlus`, and `depthMinus`.
   */
  files?: TrackFiles;
  /**
   * Inferred when omitted: from the files named, when only one type reads them, such as methylC's
   * files or a BigWig file with a reference sequence (dynseq); otherwise from the main file's
   * extension.
   */
  type?: UrlTrackType;
  /** The main file's name, or methylC's first file's, without its extension when omitted. */
  title?: string;
  /**
   * For BigBed: the columns to read. When omitted, the file's header chooses them. A given
   * preset is checked only against the file's total column count.
   */
  bedSchema?: BigBedPreset;
  /** `#RRGGBB`. The type's default color when omitted. */
  color?: string;
  /** For methylC: each channel's color, `#RRGGBB`. A channel left out keeps its own. */
  colors?: ChannelColors;
  /**
   * In pixels. The type's default height when omitted. BigBed, gene, and cCRE tracks keep their
   * number of rows, so their rows grow with it, as their settings do; BAM ignores it, sizing
   * itself from its sections.
   */
  height?: number;
  /** Shown as the nearest display the type has. The type's default display when omitted. */
  visibility?: TrackVisibility;
  /** One of the type's own displays, which wins over `visibility`. */
  display?: string;
  /** Copied onto the track. At most `maxTrackMetadataBytes` as JSON. */
  metadata?: TrackMetadata;
};

/** A request's file: `url` for its main file, or another by name. */
export type RequestFile = "url" | TrackFileName;

export type AddedUrlTrack = { id: string; title: string; type: UrlTrackType };

/** The curated Library entry matching a URL, with a link when the assembly can show it. */
export type LibraryTrackMatch = {
  id: string;
  title: string;
  assembly: string;
  group: string;
  collection: string;
  href?: string;
};

export type FindLibraryTrack = (
  url: URL,
  assembly: string,
) => Promise<LibraryTrackMatch | undefined>;

/** Why a request can't be added, with the file to blame when one is, or the Library's own track. */
export type Failure = {
  ok: false;
  code: string;
  error: string;
  file?: RequestFile;
  libraryTrack?: LibraryTrackMatch;
};
/** Why one request can't be added. `index` is its position in the batch. */
export type RequestFailure = Omit<Failure, "ok"> & { index: number };
/**
 * The tracks a batch added, in order, or why it added none. A `TRACKS_NOT_ADDED` failure also
 * lists each failing request, in order.
 */
export type UrlTracksOutcome =
  | { ok: true; tracks: AddedUrlTrack[] }
  | (Failure & { failures?: RequestFailure[] });
/** A track created from a request, and what it reports once added. */
export type ResolvedTrack = { ok: true; track: AnyTrackInstance; added: AddedUrlTrack };

/**
 * Where a request is checked: the assembly whose reference sequence it defaults to, and how to
 * find the Library's own track for a file that can only be added from there.
 */
export type CheckContext = {
  assembly: string;
  findTrack: FindLibraryTrack;
  signal: AbortSignal;
};

/**
 * What a request's files hold once checked: its type, the config its files decide, and the title
 * its files give it. It stands until the request's files change, so other choices can change
 * without checking the files again.
 */
export type CheckedFiles = { type: UrlTrackType; config: unknown; fileTitle: string };

// The reference sequence each assembly's tracks default to, where a type needs one. Hosting them
// ourselves: #686.
const referenceSequences: Record<string, string> = {
  hg38: "https://hgdownload.soe.ucsc.edu/goldenPath/hg38/bigZips/hg38.2bit",
};

/** The 2bit reference sequence a track of the assembly reads when its request names none. */
export function referenceSequenceUrl(assembly: string): string | undefined {
  return referenceSequences[assembly];
}

// File extensions that name a track type, matched case-insensitively at the end of the path.
const extensionTypes: [extension: string, type: UrlTrackType][] = [
  [".bigwig", "bigwig"],
  [".bw", "bigwig"],
  [".bigbed", "bigbed"],
  [".bb", "bigbed"],
  [".bam", "bam"],
];

// The format of each type's main file, which its extension names.
const mainFormats: Record<UrlTrackType, UrlTrackType | undefined> = {
  bigwig: "bigwig",
  dynseq: "bigwig",
  bigbed: "bigbed",
  gene: "bigbed",
  "ccre-bigbed": "bigbed",
  bam: "bam",
  methylc: undefined,
};

// The files each type reads besides its main one, to look names up in.
const othersByType = Object.fromEntries(
  urlTrackTypeSchema.options.map((type): [UrlTrackType, ReadonlySet<TrackFileName>] => [
    type,
    new Set(typeFiles[type].others),
  ]),
) as Record<UrlTrackType, ReadonlySet<TrackFileName>>;

const conjunction = new Intl.ListFormat("en-US");

// Plain-text formats the browser cannot read, matched the same way after any `.gz`, with the
// indexed format each converts to and the UCSC tool that converts it.
const textFormats: [extension: string, format: string, target: string, tool: string][] = [
  [".bed", "BED", "BigBed", "bedToBigBed"],
  [".bedgraph", "bedGraph", "BigWig", "bedGraphToBigWig"],
  [".wig", "WIG", "BigWig", "wigToBigWig"],
];

// The display each type shows for a visibility: the nearest one it has. Change the mapping here.
const visibilityDisplays = {
  bigwig: { dense: "dense", squish: "full", pack: "full", full: "full" },
  bigbed: { dense: "dense", squish: "squish", pack: "squish", full: "squish" },
  "ccre-bigbed": { dense: "dense", squish: "squish", pack: "squish", full: "squish" },
  gene: { dense: "merged", squish: "merged", pack: "tagged", full: "full" },
  bam: { dense: "dense", squish: "squish", pack: "pack", full: "full" },
  dynseq: { dense: "dense", squish: "full", pack: "full", full: "full" },
  methylc: { dense: "split", squish: "split", pack: "split", full: "split" },
} as const satisfies Record<UrlTrackType, Record<TrackVisibility, string>>;

const modules = {
  bigwig: bigWigModule,
  bigbed: bigBedModule,
  gene: geneModule,
  "ccre-bigbed": ccreBigBedModule,
  bam: bamModule,
  dynseq: dynseqModule,
  methylc: methylCModule,
} as const satisfies Record<UrlTrackType, unknown>;

/** How one type checks its files, resolving the config they decide. */
type CheckFiles = (
  request: TrackRequest,
  main: URL | undefined,
  context: CheckContext,
) => Promise<unknown>;

// The URLs of a request's files, which `requestFiles` has checked are given.
const mainUrl = (request: TrackRequest) => request.url!;

const checks: Record<UrlTrackType, CheckFiles> = {
  bigwig: (request, _, { signal }) => checkBigWigFiles({ url: mainUrl(request) }, { signal }),
  bigbed: (request, _, { signal }) =>
    checkBigBedFiles({ url: mainUrl(request), bedSchema: request.bedSchema }, { signal }),
  gene: (request, _, { signal }) => checkGeneFiles({ url: mainUrl(request) }, { signal }),
  "ccre-bigbed": (request, _, { signal }) =>
    checkCcreBigBedFiles({ url: mainUrl(request) }, { signal }),
  bam: ({ files = {}, ...request }, main, { signal }) =>
    checkBamFiles(
      {
        url: mainUrl(request),
        indexUrl: files.index ?? withPathSuffix(main!, ".bai"),
        ...(files.twoBit !== undefined && { sequenceUrl: files.twoBit }),
      },
      { signal },
    ),
  dynseq: ({ files = {}, ...request }, _, { assembly, signal }) =>
    checkDynseqFiles(
      { url: mainUrl(request), twoBitUrl: files.twoBit ?? referenceSequenceUrl(assembly)! },
      { signal },
    ),
  methylc: ({ files = {} }, _, { signal }) =>
    checkMethylCFiles({ urls: methylCUrls(files) }, { signal }),
};

/** MethylC's channel URLs from a request's files, empty for each channel it doesn't name. */
function methylCUrls(files: TrackFiles): MethylCUrls {
  const strand = () => ({
    cpg: { url: "" },
    chg: { url: "" },
    chh: { url: "" },
    depth: { url: "" },
  });
  const urls = { plusStrand: strand(), minusStrand: strand() };
  for (const [name, side, channel] of methylCFileChannels)
    urls[side][channel].url = files[name] ?? "";
  return urls;
}

// The request file each config field a check names holds.
const fieldFiles = new Map<string, RequestFile>([
  ["url", "url"],
  ["indexUrl", "index"],
  ["sequenceUrl", "twoBit"],
  ["twoBitUrl", "twoBit"],
  ...methylCFileChannels.map(([name, side, channel]): [string, RequestFile] => [
    `urls.${side}.${channel}.url`,
    name,
  ]),
]);

/**
 * Check that the browser can read each request's files as a track, then add the tracks below the
 * others, in order, where the session saves them. Adds every track or none: nothing is added
 * when any request's files can't be read as a track of a supported type, its color isn't
 * `#RRGGBB` or its metadata is too large, the session lacks room for every track, or `signal`
 * aborts first.
 */
export async function addTracksFromUrls(
  trackStore: TrackStoreInstance,
  requests: readonly TrackRequest[],
  context: CheckContext,
): Promise<UrlTracksOutcome> {
  const refused = limitFailure(trackStore, requests.length);
  if (refused) return refused;
  const checked = await checkTracksFromUrls(requests, context);
  if (!checked.ok) return checked;
  return addResolvedTracks(trackStore, checked.tracks);
}

/**
 * Add tracks already created from requests below the others, in order, where the session saves
 * them: all, or none when the session lacks room for them.
 */
export function addResolvedTracks(
  trackStore: TrackStoreInstance,
  tracks: readonly ResolvedTrack[],
): UrlTracksOutcome {
  // Commands run concurrently, so another add may have filled the session during the checks.
  const filled = limitFailure(trackStore, tracks.length);
  if (filled) return filled;
  const applied = trackStore
    .getState()
    .applyTrackChanges({ add: tracks.map(({ track }) => track) });
  if (!applied.ok) return applied;
  return { ok: true, tracks: tracks.map(({ added }) => added) };
}

/**
 * Check that the browser can read each request's files as a track and create the tracks, in
 * order, without adding them anywhere. Creates every track or none, as `addTracksFromUrls` adds
 * them.
 */
export async function checkTracksFromUrls(
  requests: readonly TrackRequest[],
  context: CheckContext,
): Promise<{ ok: true; tracks: ResolvedTrack[] } | (Failure & { failures?: RequestFailure[] })> {
  const { signal } = context;
  let results: (ResolvedTrack | Failure)[];
  try {
    results = await Promise.all(
      requests.map(async (request) => {
        // A choice the files don't decide fails before they're read.
        const type = requestType(request);
        const problem = type && requestProblem(request, type);
        if (problem) return problem;
        const checked = await checkRequestFiles(request, context);
        return checked.ok ? createTrack(request, checked.files) : checked;
      }),
    );
  } catch (error) {
    if (signal.aborted) return cancelled();
    throw error;
  }
  // A check can finish just after its command is cancelled or expires.
  if (signal.aborted) return cancelled();
  const resolved: ResolvedTrack[] = [];
  const failures: RequestFailure[] = [];
  for (const [index, result] of results.entries()) {
    if (!result.ok) failures.push({ index, ...failureReason(result) });
    else resolved.push(result);
  }
  if (failures.length > 0) {
    const reasons = failures.map(
      ({ index, code, error }) => `${requestName(requests[index])}: ${code}: ${error}`,
    );
    const libraryIds = [
      ...new Set(
        failures.flatMap(({ libraryTrack }) => (libraryTrack?.href ? [libraryTrack.id] : [])),
      ),
    ];
    const libraryHelp = libraryIds.length
      ? ` Use add_collection_tracks with trackIds ${JSON.stringify(libraryIds)}.`
      : "";
    return {
      ...failure("TRACKS_NOT_ADDED", `No tracks were added. ${reasons.join(" ")}${libraryHelp}`),
      failures,
    };
  }
  return { ok: true, tracks: resolved };
}

const failureReason = ({ code, error, file, libraryTrack }: Failure) => ({
  code,
  error,
  ...(file && { file }),
  ...(libraryTrack && { libraryTrack }),
});

/** How a failure names a request: by its main file, or its first named file. */
function requestName({ url, files = {} }: TrackRequest) {
  return url ?? Object.values(files)[0] ?? "A request without files";
}

/**
 * Reads a request's files as its type reads them, after checking that it names the files its type
 * needs and that its main file isn't one the Library alone adds. A failure names the file to
 * blame, when one is. An abort rejects.
 */
export async function checkRequestFiles(
  request: TrackRequest,
  context: CheckContext,
): Promise<{ ok: true; files: CheckedFiles } | Failure> {
  const named = requestFiles(request, context.assembly);
  if (!named.ok) return named;
  const { type, main } = named;
  const libraryTrack = main && (await context.findTrack(main, context.assembly));
  context.signal.throwIfAborted();
  if (libraryTrack) return libraryFailure(libraryTrack);
  try {
    const config = await checks[type](request, main, context);
    const fileTitle = requestTitle(request) ?? urlTrackTypeLabels[type];
    return { ok: true, files: { type, config, fileTitle } };
  } catch (error) {
    if (context.signal.aborted || !(error instanceof TrackFileError)) throw error;
    const file = fieldFiles.get(error.field);
    return { ...failure(error.code, error.message), ...(file && { file }) };
  }
}

function libraryFailure(libraryTrack: LibraryTrackMatch): Failure {
  const { title, assembly, group, collection, href } = libraryTrack;
  const message = href
    ? `Add ${title} from Library → ${group} → ${collection}.`
    : `${title} is available in the ${assembly} Library.`;
  return { ...failure("LIBRARY_TRACK", message), libraryTrack };
}

/**
 * A request's type, inferred when it names none, with its main file's URL, once the request names
 * the files the type reads, each an absolute HTTP or HTTPS URL; or why it can't be checked.
 */
export function requestFiles(
  request: TrackRequest,
  assembly: string,
): { ok: true; type: UrlTrackType; main: URL | undefined } | Failure {
  const files = request.files ?? {};
  const names = Object.keys(files) as TrackFileName[];
  if (request.url === undefined && names.length === 0)
    return failure("MISSING_URL", "Give the main file's URL, or for methylC, its named files.");
  const main = request.url === undefined ? undefined : parseUrl(request.url);
  if (request.url !== undefined && !main)
    return {
      ...failure("INVALID_URL", "The URL is not an absolute HTTP or HTTPS URL."),
      file: "url",
    };
  for (const name of names)
    if (!parseUrl(files[name]!))
      return {
        ...failure(
          "INVALID_URL",
          `The ${trackFileLabels[name]} URL is not an absolute HTTP or HTTPS URL.`,
        ),
        file: name,
      };
  const type = request.type ?? inferType(main, names);
  if (!type) return unknownType(main, names);
  const label = urlTrackTypeLabels[type];
  const { main: hasMain, others } = typeFiles[type];
  const wrong = names.find((name) => !othersByType[type].has(name));
  if (wrong)
    return {
      ...failure(
        "INVALID_FILES",
        others.length === 0
          ? `${label} tracks read one file, so they have no ${wrong} file. Give the file's URL alone, or choose another type.`
          : `${label} tracks have no ${wrong} file. Their files are ${namesList(hasMain, others)}.`,
      ),
      file: wrong,
    };
  if (hasMain && !main)
    return failure(
      "MISSING_URL",
      `${label} tracks need their main file's URL, given alone beside any named files.`,
    );
  if (!hasMain && main)
    return {
      ...failure(
        "INVALID_FILES",
        `${label} tracks have no main file. Name each file instead, as in cpgPlus=URL.`,
      ),
      file: "url",
    };
  if (!hasMain && names.length === 0)
    return failure(
      "MISSING_URL",
      `${label} tracks need at least one of their files, named as in cpgPlus=URL: ${others.join(", ")}.`,
    );
  if (type === "dynseq" && files.twoBit === undefined && !referenceSequenceUrl(assembly))
    return failure(
      "MISSING_URL",
      `${label} tracks need a reference sequence, and the ${assembly} assembly has none by default. Name one, as in twoBit=URL.`,
    );
  return { ok: true, type, main };
}

const namesList = (hasMain: boolean, others: readonly TrackFileName[]) =>
  conjunction.format([...(hasMain ? ["the main file"] : []), ...others]);

/**
 * The type a request's files name when it gives none: the main file's extension's type, if it
 * reads every file named; otherwise the one type that reads them all, preferring one that reads
 * the main file's format, such as dynseq for a BigWig file with a `twoBit` reference. A type whose
 * main file is another format isn't one, so a BigWig file with a BAM index is still a BigWig.
 */
function inferType(main: URL | undefined, names: readonly TrackFileName[]) {
  const fromExtension = main && typeExtension(main)?.[1];
  const reads = urlTrackTypeSchema.options.filter((type) =>
    names.every((name) => othersByType[type].has(name)),
  );
  if (fromExtension && reads.includes(fromExtension)) return fromExtension;
  const sameFormat = reads.filter(
    (type) => fromExtension && mainFormats[type] === mainFormats[fromExtension],
  );
  if (sameFormat.length === 1) return sameFormat[0];
  const [only] = reads;
  if (names.length > 0 && reads.length === 1 && !(fromExtension && typeFiles[only].main))
    return only;
  // The extension's type, which then reports the files it doesn't read.
  return fromExtension;
}

function unknownType(main: URL | undefined, names: readonly TrackFileName[]): Failure {
  const unzipped = main?.pathname.toLowerCase().replace(/\.gz$/, "") ?? "";
  const text = textFormats.find(([extension]) => unzipped.endsWith(extension));
  if (text && names.length === 0) {
    const [, format, target, tool] = text;
    return failure(
      "UNSUPPORTED_FORMAT",
      `The URL names a plain-text ${format} file, which the browser cannot read. Convert it to ${target} with UCSC's ${tool}, then add the ${target} file's URL.`,
    );
  }
  const choices = urlTrackTypeSchema.options.join(", ");
  return failure(
    "UNKNOWN_TYPE",
    `The track type cannot be inferred from the ${names.length > 0 ? "files" : "URL"}. Choose one of: ${choices}.`,
  );
}

/**
 * The track a request makes once its files are checked, with a new ID; or why it can't, when its
 * color isn't `#RRGGBB` or its metadata is too large.
 */
export function createTrack(request: TrackRequest, checked: CheckedFiles): ResolvedTrack | Failure {
  const problem = requestProblem(request, checked.type);
  if (problem) return problem;
  const { type, fileTitle } = checked;
  const display = requestDisplay(request, type);
  const height = trackHeights(type) && request.height;
  const rows = defaultRows(type);
  let config = checked.config as object;
  // MethylC's channels without a color of the request's keep their own.
  if (type === "methylc" && request.colors) config = { ...config, colors: request.colors };
  // Rows keep their count as the height changes, as the type's settings keep them.
  if (height && rows !== undefined)
    config = { ...config, rowHeight: rowHeightFromTrackHeight(height, rows) };
  const base = {
    id: crypto.randomUUID(),
    title: request.title?.trim() || fileTitle,
    ...(request.color && { color: request.color }),
    ...(display && { display }),
    ...(height && { height }),
  };
  // The module checks its input: the config its check returned, and one of its displays.
  const create = modules[type].create as (input: unknown) => AnyTrackInstance;
  const track = create({
    base,
    config,
    ...(request.metadata && { metadata: request.metadata }),
  });
  return { ok: true, track, added: { id: base.id, title: base.title, type } };
}

/** Why a request's color or metadata can't be a track's, for its type, if they can't. */
export function requestProblem(request: TrackRequest, type: UrlTrackType): Failure | undefined {
  if (request.metadata && metadataBytes(request.metadata) > maxTrackMetadataBytes)
    return failure(
      "METADATA_TOO_LARGE",
      `The metadata is more than ${maxTrackMetadataBytes.toLocaleString("en-US")} bytes as JSON. Remove fields or shorten values.`,
    );
  if (request.color && !colorSchema(type).safeParse(request.color).success)
    return failure(
      "INVALID_COLOR",
      `The color "${request.color}" is not #RRGGBB, such as #3366cc.`,
    );
  const least = leastHeight(type);
  const { height } = request;
  if (height !== undefined && least !== undefined && !(Number.isFinite(height) && height >= least))
    return failure(
      "INVALID_HEIGHT",
      `The height ${height} is less than the ${least} pixels a ${urlTrackTypeLabels[type]} track needs.`,
    );
  if (type !== "methylc") return undefined;
  for (const channel of methylCChannelSchema.options) {
    const color = request.colors?.[channel];
    if (color !== undefined && !isHexColor(color))
      return failure(
        "INVALID_COLOR",
        `The ${channel} color "${color}" is not #RRGGBB, such as #3366cc.`,
      );
  }
  return undefined;
}

/** The displays a type's tracks can show, its default first. */
export function typeDisplays(type: UrlTrackType): readonly string[] {
  const displays: readonly string[] = modules[type].displays;
  const fallback = defaultDisplay(type);
  return [fallback, ...displays.filter((display) => display !== fallback)];
}

/** The display a request's track shows: its own, the nearest to its visibility, or the type's. */
export function requestDisplay(request: TrackRequest, type: UrlTrackType): string {
  const displays: readonly string[] = modules[type].displays;
  if (request.display !== undefined && displays.includes(request.display)) return request.display;
  if (request.visibility) return visibilityDisplays[type][request.visibility];
  return defaultDisplay(type);
}

function defaultDisplay(type: UrlTrackType): string {
  return modules[type].createInputSchema.shape.base.shape.display.parse(undefined);
}

/**
 * The title a request without one gets: its main file's name, or methylC's first file's, without
 * the extension that names its type. Undefined when it names no absolute HTTP(S) URL.
 */
export function requestTitle({ url, files = {} }: TrackRequest): string | undefined {
  const first = url ?? methylCFileChannels.map(([name]) => files[name]).find(Boolean);
  return first === undefined ? undefined : titleFromUrl(first);
}

/** The title a request without one gets, or undefined when the URL isn't absolute HTTP(S). */
export function titleFromUrl(url: string): string | undefined {
  const parsed = parseUrl(url);
  return parsed && fileTitle(parsed, typeExtension(parsed)?.[0]);
}

/** The color a request without one gets, as `#rrggbb`. */
export function defaultColor(type: UrlTrackType): string {
  return colorSchema(type).parse(undefined);
}

/** The height a request's track gets, in pixels, or undefined for BAM, which sizes itself. */
export function requestHeight(request: TrackRequest, type: UrlTrackType): number | undefined {
  if (!trackHeights(type)) return undefined;
  return request.height ?? defaultHeight(type);
}

/** Whether a type's tracks take a height: all but BAM, which stacks its sections. */
const trackHeights = (type: UrlTrackType) => type !== "bam";

function defaultHeight(type: UrlTrackType): number {
  return modules[type].createInputSchema.shape.base.shape.height.parse(undefined);
}

/**
 * The rows a type lays its features out in at its default height, for a type whose rows grow
 * with its height, as BigBed's do; undefined for one whose height is its own.
 */
function defaultRows(type: UrlTrackType): number | undefined {
  const config = modules[type].createInputSchema.shape.config as unknown as {
    shape: { rowHeight?: { parse: (value: unknown) => number } };
  };
  const rowHeight = config.shape.rowHeight?.parse(undefined);
  return rowHeight === undefined
    ? undefined
    : rowCountFromTrackHeight(defaultHeight(type), rowHeight);
}

// The least height a track's settings take: 20 pixels, or a pixel per row for a type whose rows
// grow with its height.
const minimumHeight = 20;

/** The least height a type's tracks can have, in pixels, or undefined when they take none. */
export function leastHeight(type: UrlTrackType): number | undefined {
  if (!trackHeights(type)) return undefined;
  return defaultRows(type) ?? minimumHeight;
}

/** MethylC's own color for each channel, as `#rrggbb`. */
export function defaultChannelColors(): Record<MethylCChannel, string> {
  return methylCModule.createInputSchema.shape.config.shape.colors.parse(undefined);
}

/** The colors a type's tracks accept, defaulting to the type's own. */
function colorSchema(type: UrlTrackType) {
  return modules[type].createInputSchema.shape.base.shape.color;
}

/**
 * The BED columns a BigBed file's header chooses for a request without `bedSchema`, read from the
 * file. Undefined when the URL doesn't serve a BigBed file the browser can read, or serves one the
 * Library alone adds. An abort rejects.
 */
export async function headerBedPreset(
  url: string,
  { assembly, findTrack, signal }: CheckContext,
): Promise<BigBedPreset | undefined> {
  const parsed = parseUrl(url);
  if (!parsed) return undefined;
  const match = await findTrack(parsed, assembly);
  signal.throwIfAborted();
  if (match) return undefined;
  try {
    const { bedSchema } = await checkBigBedFiles({ url }, { signal });
    return bigBedPresetSchema.safeParse(bedSchema).data;
  } catch (error) {
    if (!signal.aborted && error instanceof TrackFileError) return undefined;
    throw error;
  }
}

/**
 * The type a request names or its files imply, if it can be told without reading them, such as
 * from the main file's extension.
 */
export function requestType(request: TrackRequest): UrlTrackType | undefined {
  if (request.type) return request.type;
  const main = request.url === undefined ? undefined : parseUrl(request.url);
  return inferType(main, Object.keys(request.files ?? {}) as TrackFileName[]);
}

/** The track type a URL's file extension names, if it is an HTTP(S) URL with one. */
export function typeFromUrl(url: string): UrlTrackType | undefined {
  const parsed = parseUrl(url);
  return parsed && typeExtension(parsed)?.[1];
}

function typeExtension(url: URL) {
  const path = url.pathname.toLowerCase();
  return extensionTypes.find(([extension]) => path.endsWith(extension));
}

function failure(code: string, error: string): Failure {
  return { ok: false, code, error };
}

function cancelled() {
  return failure("CANCELLED", "Adding the tracks was cancelled.");
}

/** Refuses a batch the session has no room for. */
export function limitFailure(trackStore: TrackStoreInstance, adding: number) {
  const error = trackLimitError(trackStore.getState().tracks.length, adding);
  return error === undefined ? undefined : failure("TRACK_LIMIT", error);
}

/**
 * The URL, when it is an absolute HTTP or HTTPS URL. One missing a slash, as `https:/host`, isn't,
 * though `URL` reads it, as the track modules' settings refuse it.
 */
export function parseUrl(url: string) {
  if (!/^\s*https?:\/\//i.test(url)) return undefined;
  try {
    return new URL(url);
  } catch {
    return undefined;
  }
}

/** The file name from the URL's path, without the extension that named its type. */
function fileTitle(url: URL, extension?: string) {
  const encoded = url.pathname.split("/").at(-1) ?? "";
  const name = extension ? encoded.slice(0, -extension.length) : encoded;
  try {
    return decodeURIComponent(name) || url.hostname;
  } catch {
    // A malformed escape, such as a lone %, keeps its encoded form.
    return name || url.hostname;
  }
}

function withPathSuffix(url: URL, suffix: string) {
  const suffixed = new URL(url);
  suffixed.pathname += suffix;
  return suffixed.href;
}
