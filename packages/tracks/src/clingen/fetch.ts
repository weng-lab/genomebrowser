import type { TrackFetchContext } from "@weng-lab/genomebrowser";
import type { BigBedFileOptions, BigBedRecord } from "@weng-lab/genomic-reader";
import type { z } from "zod";
import { getCachedBigBedFile } from "../shared/cachedFiles";
import { getAutoSqlFieldNames } from "../shared/autoSql";
import { haploSchema, triploSchema, geneDiseaseSchema, cspecSchema } from "./schema";
import type { ClinGenConfig } from "./schema";

export type ClinGenItem =
  | (BigBedRecord<typeof haploSchema> & { dataset: "clinGenHaplo"; color: string })
  | (BigBedRecord<typeof triploSchema> & { dataset: "clinGenTriplo"; color: string })
  | (BigBedRecord<typeof geneDiseaseSchema> & { dataset: "clinGenGeneDisease"; color: string })
  | (BigBedRecord<typeof cspecSchema> & { dataset: "clinGenCspec"; color: string });

export async function fetchClinGen({
  track: { config },
  demand: { region, assembly },
  signal,
  resources,
}: TrackFetchContext<ClinGenConfig>): Promise<ClinGenItem[]> {
  if (assembly.id !== "hg38") {
    throw new Error("UCSC ClinGen tracks require the hg38 assembly.");
  }

  async function read<Schema extends z.ZodObject>(schema: BigBedFileOptions<Schema>["schema"]) {
    const file = getCachedBigBedFile(resources, config.url, schema);
    const { definedFieldCount, fieldCount, autoSql } = await file.getMetadata({ signal });
    const expected = ["chrom", "chromStart", "chromEnd", ...Object.keys(schema.shape)];
    const names = autoSql === undefined ? [] : getAutoSqlFieldNames(autoSql);
    if (
      definedFieldCount !== 9 ||
      fieldCount !== expected.length ||
      names.length !== expected.length ||
      names.some((name, index) => name !== expected[index])
    ) {
      throw new Error(
        `The BigBed AutoSQL layout does not match UCSC ${config.dataset} (BED9+${expected.length - 9}).`,
      );
    }
    return file.read(region, { signal });
  }

  const dataset = config.dataset;
  switch (dataset) {
    case "clinGenHaplo":
      return (await read(haploSchema)).map((row) => ({ ...row, dataset, color: row.reserved }));
    case "clinGenTriplo":
      return (await read(triploSchema)).map((row) => ({ ...row, dataset, color: row.reserved }));
    case "clinGenGeneDisease":
      return (await read(geneDiseaseSchema)).map((row) => ({
        ...row,
        dataset,
        color: row.itemRgb,
      }));
    case "clinGenCspec":
      return (await read(cspecSchema)).map((row) => ({ ...row, dataset, color: row.reserved }));
  }
}
