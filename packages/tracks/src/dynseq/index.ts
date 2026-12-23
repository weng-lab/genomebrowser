import type { ModuleCreateInput } from "@weng-lab/genomebrowser";
import { defineTrackModule } from "@weng-lab/genomebrowser";
import { fetchDynseq } from "./fetch";
import { DenseDynseq, FullDynseq } from "./render";
import { configSchema } from "./schema";
import { DynseqSettings } from "./settings";
import { DynseqTooltip } from "./tooltip";
import type { DynseqItem } from "./types";

/**
 * A per-base score track after Kundaje et al.: a filled signal when zoomed out,
 * becoming reference nucleotides scaled by their score when zoomed in, with
 * negative scores below the axis. Suits conservation and model attribution
 * signals, where which base carries the score is the point.
 */
export const dynseqModule = defineTrackModule<DynseqItem>()({
  type: "dynseq",
  defaults: { height: 80, color: "#2266aa" },
  configSchema,
  fetch: fetchDynseq,
  render: { full: FullDynseq, dense: DenseDynseq },
  settingsComponent: DynseqSettings,
  tooltipComponent: DynseqTooltip,
});

export type DynseqCreateInput = ModuleCreateInput<typeof dynseqModule>;
export { checkDynseqFiles } from "./check";
export { NUCLEOTIDE_COLORS, NUCLEOTIDE_GLYPHS } from "./glyphs";
export type { DynseqData, DynseqPoint, DynseqItem, DynseqInteraction } from "./types";

export type DynseqDisplay = (typeof dynseqModule)["displays"][number];
export type { DynseqConfig } from "./schema";
