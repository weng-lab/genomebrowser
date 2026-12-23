import type { ModuleCreateInput } from "@weng-lab/genomebrowser";
import { defineTrackModule } from "@weng-lab/genomebrowser";
import { configSchema } from "./schema";
import { createBigWigViewport } from "./viewport";
import { fetchBigWig } from "./fetch";
import { DenseBigWig, FullBigWig } from "./render";
import { BigWigSettings } from "./settings";
import { BigWigTooltip } from "./tooltip";
import type { BigWigPoint } from "./types";

export const bigWigModule = defineTrackModule<BigWigPoint>()({
  type: "bigwig",
  defaults: { height: 80, color: "#2266aa" },
  configSchema,
  fetch: fetchBigWig,
  createViewport: createBigWigViewport,
  render: { full: FullBigWig, dense: DenseBigWig },
  settingsComponent: BigWigSettings,
  tooltipComponent: BigWigTooltip,
});

export type BigWigCreateInput = ModuleCreateInput<typeof bigWigModule>;
export { checkBigWigFiles } from "./check";
export type { BigWigData, BigWigFetchData, BigWigInteraction, BigWigPoint, YRange } from "./types";

export type BigWigDisplay = (typeof bigWigModule)["displays"][number];
export type { BigWigConfig, BigWigSignalOptions, SignalSource, YRangeOverride } from "./schema";
