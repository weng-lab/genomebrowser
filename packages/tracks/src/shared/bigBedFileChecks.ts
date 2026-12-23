import {
  bed3Schema,
  createBigBedFile,
  type BigBedHeader,
  type BigBedMetadata,
} from "@weng-lab/genomic-reader";
import { bigBedFieldNames } from "./autoSql";
import { bedSchemas, type BedSchemaKey } from "./bedSchemas";
import {
  TrackFileError,
  openTrackFile,
  readTrackFile,
  type TrackFile,
  type TrackFileCheckOptions,
} from "./fileChecks";

export const bigBedFile = { field: "url", name: "BigBed file" };

/** Opens a BigBed file for format checks. */
export function openBigBedFile(url: string, trackFile: TrackFile = bigBedFile) {
  return openTrackFile(trackFile, () => createBigBedFile({ url, schema: bed3Schema }));
}

/**
 * Checks that a URL serves a BigBed file with the layout a track needs, by reading its metadata.
 * `checkLayout` throws, saying what the track needs, when it's another layout.
 */
export async function checkBigBedLayout(
  url: string,
  checkLayout: (metadata: BigBedMetadata) => void,
  { signal, file = bigBedFile }: TrackFileCheckOptions & { file?: TrackFile } = {},
): Promise<void> {
  const bigBed = openBigBedFile(url, file);
  const metadata = await readTrackFile(file, () => bigBed.getMetadata({ signal }), signal);
  try {
    checkLayout(metadata);
  } catch (error) {
    throw new TrackFileError(
      "UNREADABLE",
      file.field,
      error instanceof Error ? error.message : String(error),
      { cause: error },
    );
  }
}

/** Reads a BigBed file's header, which holds its column counts. */
export async function readBigBedHeader(url: string, signal?: AbortSignal): Promise<BigBedHeader> {
  const bigBed = openBigBedFile(url);
  return readTrackFile(bigBedFile, () => bigBed.getHeader({ signal }), signal);
}

/**
 * Rejects a BigBed file whose header declares too few columns for a preset. Only the total
 * counts: tracks read columns by position, whether the file declares them standard or custom.
 */
export function checkBedSchemaColumns(header: BigBedHeader, key: BedSchemaKey): void {
  const columns = bigBedFieldNames(bedSchemas[key]).length;
  if (header.fieldCount < columns)
    throw new TrackFileError(
      "UNREADABLE",
      bigBedFile.field,
      `The ${bigBedFile.name} has ${header.fieldCount} columns; ${key} needs ${columns}.`,
    );
}
