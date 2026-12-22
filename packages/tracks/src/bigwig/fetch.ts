import type { TrackFetchContext } from "@weng-lab/genomebrowser";
import { readCachedBigWigRecords } from "../shared/cachedFiles";
import { fetchSignal } from "./layered-fetch";
import type { BigWigFetchData } from "./types";
import type { BigWigConfig } from "./schema";

export async function fetchBigWig(
  context: TrackFetchContext<BigWigConfig>,
): Promise<BigWigFetchData> {
  const {
    track: { config },
    demand: { region, width },
    resources,
    signal,
  } = context;
  if (config.signal) return { series: await fetchSignal(context, config.signal) };
  return readCachedBigWigRecords(resources, config.url, region, width, signal);
}
