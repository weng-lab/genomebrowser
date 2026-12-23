import type { TrackFetchContext } from "@weng-lab/genomebrowser";
import type { BigBedFileOptions, BigBedRecord } from "@weng-lab/genomic-reader";
import type { z } from "zod";
import { bigBedFieldNames, bigBedLayoutMismatch } from "../shared/autoSql";
import {
  getCachedBigBedFile,
  readBigBedItemsOrSummary,
  type BigBedIntervalData,
} from "../shared/cachedFiles";
import {
  conservedElementSchema,
  gapSchema,
  segmentalDuplicationSchema,
  simpleRepeatSchema,
  type UcscAnnotation,
  type UcscAnnotationConfig,
} from "./schema";

export type UcscAnnotationData = BigBedIntervalData<UcscAnnotation>;

export async function fetchUcscAnnotations({
  track: { config },
  demand: { region, width, assembly },
  resources,
  signal,
}: TrackFetchContext<UcscAnnotationConfig>): Promise<UcscAnnotationData> {
  async function read<Schema extends z.ZodObject>(
    schema: BigBedFileOptions<Schema>["schema"],
    standardFields: number,
    annotation: (row: BigBedRecord<Schema>) => UcscAnnotation,
  ): Promise<UcscAnnotationData> {
    const file = getCachedBigBedFile(resources, config.url, schema);
    const metadata = await file.getMetadata({ signal });
    const fields = bigBedFieldNames(schema);
    if (bigBedLayoutMismatch(metadata, standardFields, fields)) {
      throw new Error(
        `Expected a UCSC ${config.dataset} BigBed with BED${standardFields}+${fields.length - standardFields} and its AutoSQL fields.`,
      );
    }

    const data = await readBigBedItemsOrSummary(file, metadata, region, width, signal);
    return data.kind === "items" ? { kind: "items", items: data.items.map(annotation) } : data;
  }

  const { dataset } = config;
  switch (dataset) {
    case "simpleRepeat":
      return read(simpleRepeatSchema, 4, (row) => ({ ...row, dataset }));
    case "gap":
      return read(gapSchema, 3, (row) => ({ ...row, dataset }));
    case "genomicSuperDups":
      return read(segmentalDuplicationSchema, 6, (row) => ({ ...row, dataset }));
    case "phastConsElements100way":
      if (assembly.id !== "hg38") {
        throw new Error("phastCons Conserved Elements requires the hg38 assembly.");
      }
      return read(conservedElementSchema, 5, (row) => {
        const chromosomeLength = assembly.chromosomes[row.chromosome];
        if (
          typeof chromosomeLength !== "number" ||
          row.start >= row.end ||
          row.end > chromosomeLength
        ) {
          throw new Error(
            "Invalid genomic coordinates in the phastCons Conserved Elements BigBed.",
          );
        }
        return { ...row, dataset };
      });
  }
}
