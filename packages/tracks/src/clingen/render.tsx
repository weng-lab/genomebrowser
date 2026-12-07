import type { TrackRendererProps } from "@weng-lab/genomebrowser";
import { useBigBedIntervals } from "../bigbed/render";
import { ClinGenDetails } from "./details";
import type { ClinGenItem } from "./fetch";
import type { ClinGenConfig } from "./schema";

type Props = TrackRendererProps<ClinGenConfig, ClinGenItem[]>;

export function DenseClinGen(props: Props) {
  return useBigBedIntervals(props, "dense", ClinGenDetails);
}

export function PackedClinGen(props: Props) {
  return useBigBedIntervals(props, "pack", ClinGenDetails);
}

export function FullClinGen(props: Props) {
  return useBigBedIntervals(props, "full", ClinGenDetails);
}
