import { checkBigWigFile, checkTwoBitFile, type TrackFileCheckOptions } from "../shared/fileChecks";

const bigWigFile = { field: "url", name: "BigWig file" };
const twoBitFile = { field: "twoBitUrl", name: "2bit reference" };

/** Checks that a URL serves a BigWig file of scores, by reading its header. */
export async function checkDynseqScores(url: string, { signal }: TrackFileCheckOptions = {}) {
  await checkBigWigFile(bigWigFile, url, signal);
}

/** Checks that a URL serves a 2bit reference sequence, by reading its sequence index. */
export async function checkDynseqReference(url: string, { signal }: TrackFileCheckOptions = {}) {
  await checkTwoBitFile(twoBitFile, url, signal);
}

/**
 * Checks that the URLs serve a BigWig file of scores and a 2bit reference sequence, by reading the
 * BigWig header and the 2bit sequence index. Returns the config fields to create the track with,
 * or rejects with a `TrackFileError` whose `field` names the failing file.
 */
export async function checkDynseqFiles(
  source: { url: string; twoBitUrl: string },
  options?: TrackFileCheckOptions,
): Promise<{ url: string; twoBitUrl: string }> {
  const { url, twoBitUrl } = source;
  await checkDynseqScores(url, options);
  await checkDynseqReference(twoBitUrl, options);
  return { url, twoBitUrl };
}
