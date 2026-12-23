import type { TrackFetchContext } from "@weng-lab/genomebrowser";
import type { BigBedFileOptions, BigBedMetadata, BigBedRecord } from "@weng-lab/genomic-reader";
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

/** Each dataset's columns, and how many of them are standard BED. */
const layouts = {
  simpleRepeat: { standardFields: 4, fields: bigBedFieldNames(simpleRepeatSchema) },
  gap: { standardFields: 3, fields: bigBedFieldNames(gapSchema) },
  genomicSuperDups: { standardFields: 6, fields: bigBedFieldNames(segmentalDuplicationSchema) },
  phastConsElements100way: {
    standardFields: 5,
    fields: bigBedFieldNames(conservedElementSchema),
  },
};

/** Rejects a file whose columns aren't those of the dataset. */
export function checkUcscAnnotationLayout(
  metadata: BigBedMetadata,
  dataset: UcscAnnotationConfig["dataset"],
) {
  const { standardFields, fields } = layouts[dataset];
  if (bigBedLayoutMismatch(metadata, standardFields, fields)) {
    throw new Error(
      `Expected a UCSC ${dataset} BigBed with BED${standardFields}+${fields.length - standardFields} and its AutoSQL fields.`,
    );
  }
}

export async function fetchUcscAnnotations({
  track: { config },
  demand: { region, width, assembly },
  resources,
  signal,
}: TrackFetchContext<UcscAnnotationConfig>): Promise<UcscAnnotationData> {
  async function read<Schema extends z.ZodObject>(
    schema: BigBedFileOptions<Schema>["schema"],
    annotation: (row: BigBedRecord<Schema>) => UcscAnnotation,
  ): Promise<UcscAnnotationData> {
    const file = getCachedBigBedFile(resources, config.url, schema);
    const metadata = await file.getMetadata({ signal });
    checkUcscAnnotationLayout(metadata, config.dataset);

    const data = await readBigBedItemsOrSummary(file, metadata, region, width, signal);
    return data.kind === "items" ? { kind: "items", items: data.items.map(annotation) } : data;
  }

  const { dataset } = config;
  switch (dataset) {
    case "simpleRepeat":
      return read(simpleRepeatSchema, (row) => ({ ...row, dataset }));
    case "gap":
      return read(gapSchema, (row) => ({ ...row, dataset }));
    case "genomicSuperDups":
      return read(segmentalDuplicationSchema, (row) => ({ ...row, dataset }));
    case "phastConsElements100way":
      if (assembly.id !== "hg38") {
        throw new Error("phastCons Conserved Elements requires the hg38 assembly.");
      }
      return read(conservedElementSchema, (row) => {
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
