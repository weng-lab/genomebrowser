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
 * Checks that a URL serves a BAM file to read in place of a track's own, by reading its header.
 * Finds its index too when that's at the BAM URL with `.bai` added to its path. Without one there, the track
 * keeps its index, to change next: files stored apart can only change one at a time.
 */
export async function checkBamReplacement(
  url: string,
  { signal }: TrackFileCheckOptions = {},
): Promise<{ url: string; indexUrl?: string }> {
  const { file, indexUrl } = openTrackFile(bamFile, () => {
    const beside = new URL(url);
    beside.pathname += ".bai";
    return { file: createBamFile({ url, indexUrl: beside.href }), indexUrl: beside.href };
  });
  await readTrackFile(bamFile, () => file.getHeader({ signal }), signal);
  try {
    await file.checkIndex({ signal });
    return { url, indexUrl };
  } catch {
    signal?.throwIfAborted();
    return { url };
  }
}

/** Checks that a URL serves a 2bit reference, by reading its sequence index. */
export async function checkBamSequence(url: string, { signal }: TrackFileCheckOptions = {}) {
  await checkTwoBitFile(sequenceFile, url, signal);
}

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
