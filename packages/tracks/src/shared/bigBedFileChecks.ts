import { bed3Schema, createBigBedFile, type BigBedHeader } from "@weng-lab/genomic-reader";
import { bigBedFieldNames } from "./autoSql";
import { bedSchemas, type BedSchemaKey } from "./bedSchemas";
import { TrackFileError, openTrackFile, readTrackFile } from "./fileChecks";

export const bigBedFile = { field: "url", name: "BigBed file" };

/** Opens a BigBed file for format checks. */
export function openBigBedFile(url: string) {
  return openTrackFile(bigBedFile, () => createBigBedFile({ url, schema: bed3Schema }));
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
