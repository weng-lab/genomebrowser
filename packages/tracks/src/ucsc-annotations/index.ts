import { defineTrackModule, type ModuleCreateInput } from "@weng-lab/genomebrowser";
import { UcscAnnotationDetails, UcscAnnotationTooltip } from "./details";
import { fetchUcscAnnotations } from "./fetch";
import {
  DenseUcscAnnotation,
  FullUcscAnnotation,
  PackedUcscAnnotation,
  SquishedUcscAnnotation,
} from "./render";
import { ucscAnnotationConfigSchema, type UcscAnnotation } from "./schema";
import { UcscAnnotationSettings } from "./settings";

export const ucscAnnotationModule = defineTrackModule<UcscAnnotation>()({
  type: "ucsc-annotations",
  defaults: { height: 14, color: "#202124" },
  configSchema: ucscAnnotationConfigSchema,
  fetch: fetchUcscAnnotations,
  render: {
    dense: DenseUcscAnnotation,
    squish: SquishedUcscAnnotation,
    pack: PackedUcscAnnotation,
    full: FullUcscAnnotation,
  },
  settingsComponent: UcscAnnotationSettings,
  tooltipComponent: UcscAnnotationTooltip,
  detailsComponent: UcscAnnotationDetails,
});

export type { UcscAnnotation, UcscAnnotationConfig, UcscAnnotationDataset } from "./schema";
export type UcscAnnotationCreateInput = ModuleCreateInput<typeof ucscAnnotationModule>;
export type UcscAnnotationDisplay = (typeof ucscAnnotationModule)["displays"][number];
