import { createBamFile } from "@weng-lab/genomic-reader";
import {
  checkTwoBitFile,
  openTrackFile,
  readTrackFile,
  type TrackFileCheckOptions,
} from "../shared/fileChecks";

const bamFile = { field: "url", name: "BAM file" };
const indexFile = { field: "indexUrl", name: "BAI index" };
const sequenceFile = { field: "sequenceUrl", name: "2bit reference" };

/**
 * Checks that the URLs serve a BAM file and its BAI index, by reading the BAM header and the
 * start of the index, and, when `sequenceUrl` is given, a 2bit reference, by reading its sequence
 * index. Returns the config fields to create the track with, or rejects with a `TrackFileError`
 * whose `field` names the failing file.
 */
export async function checkBamFiles(
  source: { url: string; indexUrl: string; sequenceUrl?: string },
  options?: TrackFileCheckOptions,
): Promise<{ url: string; indexUrl: string; sequenceUrl?: string }> {
  const signal = options?.signal;
  const { url, indexUrl, sequenceUrl } = source;
  // The reader checks both URLs at once, so check the BAM URL alone to tell which one is invalid.
  openTrackFile(bamFile, () => createBamFile({ url, indexUrl: url }));
  const file = openTrackFile(indexFile, () => createBamFile({ url, indexUrl }));
  await readTrackFile(bamFile, () => file.getHeader({ signal }), signal);
  await readTrackFile(indexFile, () => file.checkIndex({ signal }), signal);
  if (sequenceUrl === undefined) return { url, indexUrl };
  await checkTwoBitFile(sequenceFile, sequenceUrl, signal);
  return { url, indexUrl, sequenceUrl };
}
