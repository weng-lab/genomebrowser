import { normalizeRegion, parseDisplayRegion } from "@weng-lab/genomebrowser/genome";
import { z } from "zod";
import { assemblyDefinition } from "../assemblyDefinitions";
import { regionSchema } from "../region";
import { defineStateCommand } from "./define";

const regionFormat =
  'Use one-based text like "chr1:1,001-2,000" or "chr1:1", or a zero-based, half-open { chromosome, start, end } object.';

const displayRegion = z
  .string()
  // Core also reads three whitespace-separated fields as zero-based BED coordinates.
  .includes(":")
  .transform((text, ctx) => {
    try {
      return parseDisplayRegion(text);
    } catch {
      ctx.addIssue(regionFormat);
      return z.NEVER;
    }
  })
  .pipe(regionSchema)
  .describe('One-based, inclusive display text, such as "chr1:1,001-2,000" or "chr1:1".');

export const setRegion = defineStateCommand({
  name: "set_region",
  access: "write",
  description:
    "Move the genome browser to a region. Pass user-typed coordinates unchanged as one-based, inclusive text. Use an object for zero-based, half-open coordinates. BED text is not accepted. Returns the zero-based, half-open region shown and whether it was clamped to the chromosome.",
  params: z.strictObject({
    region: z.union([displayRegion, regionSchema.describe("Zero-based, half-open coordinates.")], {
      error: regionFormat,
    }),
  }),
  result: z.strictObject({ region: regionSchema, clamped: z.boolean() }),
  run(snapshot, { region }) {
    const { assembly } = snapshot.browser;
    const definition = assemblyDefinition(assembly);
    if (!definition) {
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
    const outcome = normalizeRegion(region, definition.assembly);
    if (!outcome.ok) return outcome;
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
