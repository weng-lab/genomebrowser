import { bigBedFieldNames } from "../shared/autoSql";
import { bigBedFile, openBigBedFile } from "../shared/bigBedFileChecks";
import { TrackFileError, readTrackFile, type TrackFileCheckOptions } from "../shared/fileChecks";
import { isManeSchema, maneColumnCount, maneSchemaError } from "./data/mane";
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
  const signal = options?.signal;
  const file = openBigBedFile(source.url);
  const header = await readTrackFile(bigBedFile, () => file.getHeader({ signal }), signal);
  // Gene files often declare every column standard, so only the total is meaningful.
  if (header.fieldCount < bigGenePredColumns)
    throw new TrackFileError(
      "UNREADABLE",
      bigBedFile.field,
      `The ${bigBedFile.name} has ${header.fieldCount} columns; gene tracks read BigGenePred files, which have ${bigGenePredColumns}.`,
    );
  if (header.fieldCount === maneColumnCount) {
    const metadata = await readTrackFile(bigBedFile, () => file.getMetadata({ signal }), signal);
    if (!isManeSchema(metadata))
      throw new TrackFileError("UNREADABLE", bigBedFile.field, maneSchemaError);
  }
  return { url: source.url };
}
