import type { TrackFetchContext } from "@weng-lab/genomebrowser";
import type { BigBedFileOptions, BigBedRecord } from "@weng-lab/genomic-reader";
import type { z } from "zod";
import { getCachedBigBedFile, readBigBedSummaries } from "../shared/cachedFiles";
import type { RepeatSummaryData } from "./coverage";
import { prepareRepeat } from "./joined/prepare";
import { bigRmskSchema } from "./joined/schema";
import { validateRepeatMaskerLayout } from "./layout";
import type { RepeatMaskerConfig } from "./schema";
import { repeatCategory } from "./standard/presentation";
import { standardRepeatMaskerSchema } from "./standard/schema";
import type { RepeatMaskerData } from "./types";

export async function fetchRepeatMasker({
  track: { config },
  demand: { region, width },
  resources,
  signal,
}: TrackFetchContext<RepeatMaskerConfig>): Promise<RepeatMaskerData> {
  const view = config.view;
  const url = config.sources[view];

  async function read<Schema extends z.ZodObject>(
    schema: BigBedFileOptions<Schema>["schema"],
  ): Promise<BigBedRecord<Schema>[] | RepeatSummaryData> {
    const file = getCachedBigBedFile(resources, url, schema);
    const metadata = await file.getMetadata({ signal });
    validateRepeatMaskerLayout(metadata, view);
    if (region.end - region.start <= config.maxDetailBases) {
      return file.read(region, { signal });
    }

    const summaries = await readBigBedSummaries(file, metadata.zoomLevels, region, width, signal);
    return summaries ? { kind: "summary", summaries } : { kind: "detail-required" };
  }

  if (view === "standard") {
    const rows = await read(standardRepeatMaskerSchema);
    if (!Array.isArray(rows)) {
      return { view, url, data: rows };
    }
    return {
      view,
      url,
      data: {
        kind: "repeats",
        repeats: rows.map((row) => ({
          ...row,
          kind: "repeat",
          category: repeatCategory(row.repClass),
        })),
      },
    };
  }

  const rows = await read(bigRmskSchema);
  if (!Array.isArray(rows)) {
    return { view: "joined-summary", url, data: rows };
  }
  return { view, url, data: rows.map(prepareRepeat) };
}
