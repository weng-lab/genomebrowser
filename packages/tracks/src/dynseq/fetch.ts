import type { TrackFetchContext } from "@weng-lab/genomebrowser";
import {
  readCachedBigWigRecords,
  readCachedBigWigValues,
  readCachedTwoBitSequence,
} from "../shared/cachedFiles";
import type { DynseqData } from "./types";
import type { DynseqConfig } from "./schema";

export async function fetchDynseq(context: TrackFetchContext<DynseqConfig>): Promise<DynseqData> {
  const {
    track: { config, base },
    demand: { region, basePairDetail, width },
    resources,
    signal: abortSignal,
  } = context;
  if (base.display === "dense" || !basePairDetail) {
    return {
      signal: await readCachedBigWigRecords(resources, config.url, region, width, abortSignal),
      sequence: [],
    };
  }
  const [signal, sequence] = await Promise.all([
    readCachedBigWigValues(resources, config.url, region, abortSignal),
    readCachedTwoBitSequence(resources, config.twoBitUrl, region, abortSignal),
  ]);
  return { signal, sequence };
}
