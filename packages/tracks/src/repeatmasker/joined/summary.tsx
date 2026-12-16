import type { TrackRendererProps } from "@weng-lab/genomebrowser";
import { useFeatureEvents } from "../../shared/featureEvents";
import { useRowLayout } from "../../shared/layout";
import { RepeatCoverage } from "../coverage";
import type { RepeatSummaryData } from "../coverage";
import type { RepeatMaskerConfig } from "../schema";
import type { BigRmskSummaryItem } from "./types";

export function BigRmskSummary(props: TrackRendererProps<RepeatMaskerConfig, RepeatSummaryData>) {
  const { trackHeight } = useRowLayout(props.id, 1, props.config);
  const events = useFeatureEvents<BigRmskSummaryItem, RepeatMaskerConfig>({ cursor: "inherit" });
  return (
    <g data-bigrmsk-summary="">
      <rect width={props.width} height={trackHeight} fill="transparent" pointerEvents="none" />
      <RepeatCoverage {...props} events={(item) => events({ ...item, kind: "joined-summary" })} />
    </g>
  );
}
