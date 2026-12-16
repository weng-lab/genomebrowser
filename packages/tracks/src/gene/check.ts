import { bigBedFieldNames } from "../shared/autoSql";
import { bigBedFile, readBigBedHeader } from "../shared/bigBedFileChecks";
import { TrackFileError } from "../shared/fileChecks";
import type { TrackFileCheckOptions } from "../shared/fileChecks";
import { bigGenePredSchema } from "./data/schema";

const bigGenePredColumns = bigBedFieldNames(bigGenePredSchema).length;

/**
 * Checks that a URL serves a BigBed file with the BigGenePred columns, by reading its header.
 * Returns the config fields to create the track with, or rejects with a `TrackFileError`.
 */
export async function checkGeneFiles(
  source: { url: string },
  options?: TrackFileCheckOptions,
): Promise<{ url: string }> {
  const header = await readBigBedHeader(source.url, options?.signal);
  // Gene files often declare every column standard, so only the total is meaningful.
  if (header.fieldCount < bigGenePredColumns) {
    throw new TrackFileError(
      "UNREADABLE",
      bigBedFile.field,
      `The ${bigBedFile.name} has ${header.fieldCount} columns; gene tracks read BigGenePred files, which have ${bigGenePredColumns}.`,
    );
  }
  return { url: source.url };
}
