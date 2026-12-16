import { fetchOnChange } from "@weng-lab/genomebrowser";
import type { z } from "zod";
import { sourceUrlSchema } from "../shared/schemas";
import { configSchema as bigWigConfigSchema } from "../bigwig/schema";

export const configSchema = bigWigConfigSchema.extend({
  /** Reference sequence, supplying the letters drawn when zoomed in. */
  twoBitUrl: fetchOnChange(sourceUrlSchema),
});

export type DynseqConfig = z.output<typeof configSchema>;
