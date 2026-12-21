import { checkBigWigFile, type TrackFileCheckOptions } from "../shared/fileChecks";

const bigWigFile = { field: "url", name: "BigWig file" };

/**
 * Checks that a URL serves a BigWig file this track can read, by reading its header. Returns the
 * config fields to create the track with, or rejects with a `TrackFileError`.
 */
export async function checkBigWigFiles(
  source: { url: string },
  options?: TrackFileCheckOptions,
): Promise<{ url: string }> {
  await checkBigWigFile(bigWigFile, source.url, options?.signal);
  return { url: source.url };
}
