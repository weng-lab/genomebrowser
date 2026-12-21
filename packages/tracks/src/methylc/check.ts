import { TrackFileError, checkBigWigFile, type TrackFileCheckOptions } from "../shared/fileChecks";
import type { MethylCUrls } from "./schema";

const strands = [
  ["plusStrand", "plus-strand"],
  ["minusStrand", "minus-strand"],
] as const;
const channels = [
  ["cpg", "CpG"],
  ["chg", "CHG"],
  ["chh", "CHH"],
  ["depth", "depth"],
] as const;

/**
 * Checks that each channel URL a methylC track names serves a BigWig file, by reading its header.
 * An empty URL leaves its channel without data, but at least one must be given. Returns the config
 * fields to create the track with, or rejects with a `TrackFileError` whose `field` is the path of
 * the first failing channel's URL, such as `urls.minusStrand.chg.url`, in plus-strand then
 * minus-strand order, each CpG, CHG, CHH, then depth.
 */
export async function checkMethylCFiles(
  source: { urls: MethylCUrls },
  options?: TrackFileCheckOptions,
): Promise<{ urls: MethylCUrls }> {
  const signal = options?.signal;
  const files = strands.flatMap(([strand, strandName]) =>
    channels.flatMap(([channel, channelName]) => {
      const url = source.urls[strand][channel].url;
      if (url === "") return [];
      const file = {
        field: `urls.${strand}.${channel}.url`,
        name: `${strandName} ${channelName} BigWig file`,
      };
      return [{ file, url }];
    }),
  );
  if (files.length === 0)
    throw new TrackFileError(
      "INVALID_URL",
      "urls",
      "A methylC track needs the URL of at least one channel's BigWig file.",
    );
  // Read every file at once, then report the first failure in channel order.
  const results = await Promise.allSettled(
    files.map(({ file, url }) => checkBigWigFile(file, url, signal)),
  );
  signal?.throwIfAborted();
  const failed = results.find((result) => result.status === "rejected");
  if (failed) throw failed.reason;
  return { urls: source.urls };
}
