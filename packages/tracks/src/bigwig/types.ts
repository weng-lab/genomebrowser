import type { BigWigConfig } from "./schema";
import type { TrackInteraction } from "@weng-lab/genomebrowser";
import type { BigWigRecord } from "@weng-lab/genomic-reader";
import type { SignalPoint } from "../shared/signal";
import type { SignalSeries } from "./layered-fetch";
import type { SignalHover } from "./layered-render";

export type BigWigData = BigWigRecord[];
export type { YRange } from "../shared/signal";

export type BigWigFetchData = BigWigData | { series: SignalSeries[] };
export type BigWigPoint = SignalPoint | SignalHover;
export type BigWigInteraction = TrackInteraction<BigWigPoint, BigWigConfig>;
