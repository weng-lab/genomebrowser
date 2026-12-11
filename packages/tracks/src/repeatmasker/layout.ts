import type { BigBedMetadata } from "@weng-lab/genomic-reader";
import { bigBedLayoutMismatch } from "../shared/autoSql";
import { bigRmskSchema } from "./joined/schema";
import { standardRepeatMaskerSchema } from "./standard/schema";

export function validateRepeatMaskerLayout(metadata: BigBedMetadata, view: "standard" | "joined") {
  const standard = view === "standard";
  const definedFieldCount = standard ? 6 : 9;
  const schema = standard ? standardRepeatMaskerSchema : bigRmskSchema;
  const names = ["chrom", "chromStart", "chromEnd", ...Object.keys(schema.shape)];
  const layout = standard ? "UCSC BED6+11" : "bigRmsk BED9+5";

  const mismatch = bigBedLayoutMismatch(metadata, definedFieldCount, names, true);
  if (mismatch === "field-count") {
    throw new Error(
      `RepeatMasker requires the ${layout} layout (${names.length} fields, ${definedFieldCount} standard BED fields).`,
    );
  }
  if (mismatch === "autosql") {
    throw new Error(
      `RepeatMasker AutoSQL columns do not match the expected ${standard ? "UCSC rmsk" : "bigRmsk"} schema.`,
    );
  }
}
