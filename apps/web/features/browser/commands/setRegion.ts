import { hg38, normalizeRegion } from "@weng-lab/genomebrowser/genome";
import { z } from "zod";
import { regionSchema } from "../region";
import { defineStateCommand } from "./define";

export const setRegion = defineStateCommand({
  name: "set_region",
  access: "write",
  description:
    "Move the genome browser to a region. Coordinates are zero-based and half-open; out-of-bounds coordinates are clamped to the chromosome. Returns the region shown and whether it was clamped.",
  params: z.strictObject({ region: regionSchema }),
  result: z.strictObject({ region: regionSchema, clamped: z.boolean() }),
  run(snapshot, { region }) {
    const { assembly } = snapshot.browser;
    if (assembly !== hg38.id) {
      return {
        ok: false,
        code: "UNSUPPORTED_ASSEMBLY",
        error: `Unsupported assembly "${assembly}".`,
      };
    }
    // The command reports an empty name like any other unknown chromosome.
    if (region.chromosome === "") {
      return {
        ok: false,
        code: "UNKNOWN_CHROMOSOME",
        error: `Chromosome "" is not present in assembly "${assembly}".`,
      };
    }
    const outcome = normalizeRegion(region, hg38);
    if (!outcome.ok) {
      return outcome;
    }
    return {
      ok: true,
      value: { region: outcome.region, clamped: outcome.clamped },
      snapshot: {
        ...snapshot,
        browser: { ...snapshot.browser, region: outcome.region },
      },
    };
  },
});
