import { useMemo } from "react";
import type { TrackRendererProps } from "@weng-lab/genomebrowser";
import { BigLolly } from "../shared/bigLolly";
import { bigLollyHeight } from "../shared/bigLollyLayout";
import type { FeatureEvents } from "../shared/featureEvents";
import type { ClinVarInterpretation, ClinVarItem } from "./fetch";
import { significanceLabels } from "./schema";
import type { ClinVarConfig, ClinVarDisplay } from "./schema";

const axis = { min: 0, max: 5, labels: significanceLabels };

export function ClinVarInterpretations({
  records,
  display,
  region,
  visibleRegion,
  width,
  config,
  events,
}: {
  records: ClinVarInterpretation[];
  display: ClinVarDisplay;
  events: (item: ClinVarItem, label: string, focusable: boolean) => FeatureEvents;
} & Pick<
  TrackRendererProps<ClinVarConfig, unknown>,
  "region" | "visibleRegion" | "width" | "config"
>) {
  const { categories, minSubmissions, interpretationHeight, circleScale, showCategoryLabels } =
    config;
  const points = useMemo(() => {
    const selectedCategories = new Set(categories);
    return records
      .filter(
        (row) =>
          (selectedCategories.size === 0 || selectedCategories.has(row.score)) &&
          row.subIds.length >= minSubmissions,
      )
      .map((row) => ({
        item: { ...row, kind: "interpretation" as const },
        start: row.start,
        value: row.score,
        size: row.lollySize,
        color: row.reserved,
        label: row.changes || row.name,
      }));
  }, [records, categories, minSubmissions]);
  return (
    <BigLolly
      points={points}
      region={region}
      viewport={visibleRegion}
      width={width}
      height={bigLollyHeight(interpretationHeight, display)}
      display={display}
      axis={axis}
      radius={10}
      sizeScale={circleScale}
      stems={false}
      showAxisLabels={showCategoryLabels}
      events={events}
    />
  );
}
