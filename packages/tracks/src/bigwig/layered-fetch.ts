import type { BigWigRecord } from "@weng-lab/genomic-reader";
import type { TrackFetchContext } from "@weng-lab/genomebrowser";
import { readCachedBigWigRecords } from "../shared/cachedFiles";
import {
  selectedSignalSources,
  type BigWigConfig,
  type BigWigSignalOptions,
  type SignalSource,
} from "./schema";

export type SignalSeries =
  | { source: SignalSource; records: readonly BigWigRecord[] }
  | { source: SignalSource; error: true };

type WindowCache = { key: string; records: Map<string, BigWigRecord[]> };
const windowCacheKey = "bigwig-signal-window";
const concurrentReads = 4;

export async function fetchSignal(
  {
    track: { config },
    demand: { assembly, region, width },
    resources,
    signal,
  }: TrackFetchContext<BigWigConfig>,
  options: BigWigSignalOptions,
): Promise<SignalSeries[]> {
  if (assembly.id !== options.assembly) {
    throw new Error(`This signal track requires the ${options.assembly} assembly.`);
  }
  signal?.throwIfAborted();
  const sources = selectedSignalSources(config.url, options);
  if (sources.length === 0) return [];

  const key = JSON.stringify([assembly.id, region.chromosome, region.start, region.end, width]);
  const previous = resources.get<WindowCache>(windowCacheKey);
  const cache: WindowCache = previous?.key === key ? previous : { key, records: new Map() };
  resources.set(windowCacheKey, cache);
  const series = new Array<SignalSeries>(sources.length);
  let next = 0;

  async function readSources() {
    for (let index = next++; index < sources.length; index = next++) {
      signal?.throwIfAborted();
      const source = sources[index];
      try {
        const records =
          cache.records.get(source.url) ??
          (await readCachedBigWigRecords(resources, source.url, region, width, signal));
        signal?.throwIfAborted();
        cache.records.set(source.url, records);
        series[index] = { source, records };
      } catch {
        signal?.throwIfAborted();
        series[index] = { source, error: true };
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrentReads, sources.length) }, readSources));
  if (series.every((entry) => "error" in entry)) {
    throw new Error(`Could not read signal for ${sources.map(({ label }) => label).join(", ")}.`);
  }
  return series;
}
