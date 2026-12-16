import { checkBedSchemaColumns, readBigBedHeader } from "../shared/bigBedFileChecks";
import type { TrackFileCheckOptions } from "../shared/fileChecks";

/**
 * Checks that a URL serves a BigBed file with enough columns for cCRE records, by reading its
 * header. Returns the config fields to create the track with, or rejects with a `TrackFileError`.
 */
export async function checkCcreBigBedFiles(
  source: { url: string },
  options?: TrackFileCheckOptions,
): Promise<{ url: string }> {
  const header = await readBigBedHeader(source.url, options?.signal);
  checkBedSchemaColumns(header, "ccre");
  return { url: source.url };
}
