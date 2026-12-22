import { defineTrackModule, type ModuleCreateInput } from "@weng-lab/genomebrowser";
import { fetchSignal } from "./fetch";
import { DenseSignal, FullSignal, SignalTooltip, type SignalHover } from "./render";
import { signalConfigSchema } from "./schema";
import { SignalSettings } from "./settings";

export const bigWigSignalModule = defineTrackModule<SignalHover>()({
  type: "bigwig-signal",
  defaults: { height: 50, color: "#3c3c8c" },
  configSchema: signalConfigSchema,
  fetch: fetchSignal,
  render: { full: FullSignal, dense: DenseSignal },
  settingsComponent: SignalSettings,
  tooltipComponent: SignalTooltip,
});

export type BigWigSignalCreateInput = ModuleCreateInput<typeof bigWigSignalModule>;
export type { SignalConfig, SignalSource } from "./schema";
