import type { TrackSettingsProps } from "@weng-lab/genomebrowser";
import { BigBedForm } from "../bigbed/settings";
import { checkCcreBigBedFiles } from "./check";
import type { CcreBigBedConfig } from "./schema";
import type { CcreBigBedRow } from "./types";

export function CcreBigBedSettings(settings: TrackSettingsProps<CcreBigBedConfig, CcreBigBedRow>) {
  return (
    <BigBedForm
      settings={settings}
      check={(url, options) => checkCcreBigBedFiles({ url }, options)}
    />
  );
}
