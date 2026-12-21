import type { TrackFetchContext } from "@weng-lab/genomebrowser";
import type { BigBedFileOptions, BigBedRecord } from "@weng-lab/genomic-reader";
import type { z } from "zod";
import { createGeneTranscriptGeometry } from "../gene/render/glyph/geometry";
import type { GeneExon } from "../gene/types";
import { bigBedFieldNames, bigBedLayoutMismatch } from "../shared/autoSql";
import {
  getCachedBigBedFile,
  readBigBedItemsOrSummary,
  type BigBedIntervalData,
} from "../shared/cachedFiles";
import {
  gnomadCnvSchema,
  gnomadLofSchema,
  gnomadMissenseSchema,
  gnomadVariantSchema,
  type GnomadConfig,
  type GnomadItem,
  type Transcript,
} from "./schema";

export type GnomadData = BigBedIntervalData<GnomadItem>;
type Context = TrackFetchContext<GnomadConfig>;

const layouts = {
  variant: bigBedFieldNames(gnomadVariantSchema),
  cnv: bigBedFieldNames(gnomadCnvSchema),
  lof: bigBedFieldNames(gnomadLofSchema),
  missense: bigBedFieldNames(gnomadMissenseSchema),
};

export function fetchGnomad(context: Context): Promise<GnomadData> {
  if (context.demand.assembly.id !== "hg38") {
    throw new Error("gnomAD requires the hg38 assembly.");
  }
  const { dataset } = context.track.config;
  switch (dataset) {
    case "gnomadExomesVariantsV4_1":
    case "gnomadGenomesVariantsV4_1":
      return readGnomad(context, gnomadVariantSchema, 9, layouts.variant, (item) => ({
        ...item,
        kind: "variant",
        dataset,
      }));
    case "gnomadCopyNumberVariants":
      return readGnomad(context, gnomadCnvSchema, 9, layouts.cnv, (item) => ({
        ...item,
        kind: "cnv",
      }));
    case "pliByTranscriptV4_1_1":
      return readGnomad(context, gnomadLofSchema, 12, layouts.lof, (item) => ({
        ...item,
        kind: "lof",
        // UCSC puts a numeric placeholder in _loeuf when its display value is NA.
        _loeuf:
          item._loeuf !== undefined &&
          item._loeuf >= 0 &&
          !/\bLOEUF:\s*N\/?A\b/i.test(item._mouseOver ?? "")
            ? item._loeuf
            : undefined,
        geometry: transcriptGeometry(item),
      }));
    case "missenseByTranscriptV4_1_1":
      return readGnomad(context, gnomadMissenseSchema, 12, layouts.missense, (item) => ({
        ...item,
        kind: "missense",
        _zscore: /\bZ:\s*N\/?A\b/i.test(item._mouseOver ?? "") ? undefined : item._zscore,
        geometry: transcriptGeometry(item),
      }));
  }
}

async function readGnomad<Schema extends z.ZodObject>(
  { track: { config }, demand: { region, width }, resources, signal }: Context,
  schema: BigBedFileOptions<Schema>["schema"],
  columns: number,
  names: readonly string[],
  toItem: (record: BigBedRecord<Schema>) => GnomadItem,
): Promise<GnomadData> {
  const file = getCachedBigBedFile<Schema>(resources, config.url, schema);
  const metadata = await file.getMetadata({ signal });
  if (bigBedLayoutMismatch(metadata, columns, names)) {
    throw new Error(`The BigBed layout does not match the UCSC ${config.dataset} schema.`);
  }
  const data = await readBigBedItemsOrSummary(file, metadata, region, width, signal);
  return data.kind === "items" ? { kind: "items", items: data.items.map(toItem) } : data;
}

function transcriptGeometry(item: Omit<Transcript, "kind" | "geometry">) {
  const { blockCount, chromStarts, blockSizes } = item;
  if (blockCount === 0 || chromStarts.length !== blockCount || blockSizes.length !== blockCount) {
    throw new Error(`Invalid exon block count for gnomAD transcript ${item.name}.`);
  }
  const exons = chromStarts.map((offset, index): GeneExon => {
    const start = item.start + offset;
    const end = start + blockSizes[index];
    const previousEnd =
      index === 0 ? item.start : item.start + chromStarts[index - 1] + blockSizes[index - 1];
    if (start < previousEnd || end <= start || end > item.end) {
      throw new Error(`Invalid exon coordinates for gnomAD transcript ${item.name}.`);
    }
    return { start, end, frame: -1 };
  });
  const { introns, exonParts } = createGeneTranscriptGeometry({
    exons,
    strand: item.strand,
    source: item,
  });
  return {
    introns: introns.map(({ kind, start, end }) => ({ kind, start, end, id: `intron-${start}` })),
    exonParts: exonParts.map(({ kind, start, end }) => ({
      kind,
      start,
      end,
      id: `${kind}-${start}`,
    })),
  };
}
