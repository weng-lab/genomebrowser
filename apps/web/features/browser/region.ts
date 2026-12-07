import { z } from "zod";

/**
 * A normalized, zero-based, half-open genomic region (`start >= 0`, `end > start`), as sessions
 * save it and commands return it. For command inputs that clamp negative or out-of-bounds
 * coordinates through `normalizeAssemblyRegion`, use {@link regionInputSchema}.
 */
export const regionSchema = z
  .strictObject({
    chromosome: z.string(),
    start: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
    end: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  })
  .refine((region) => region.end > region.start, "end must exceed start");

/**
 * Unclamped zero-based, half-open genomic region input for commands that normalize and clamp
 * against an assembly via `normalizeAssemblyRegion` (accepts negative starts so they clamp to 0).
 */
export const regionInputSchema = z.strictObject({
  chromosome: z.string().min(1),
  start: z.number().int().min(Number.MIN_SAFE_INTEGER).max(Number.MAX_SAFE_INTEGER),
  end: z.number().int().min(Number.MIN_SAFE_INTEGER).max(Number.MAX_SAFE_INTEGER),
});
