import type { GenomicRegion } from "@weng-lab/genomebrowser";

export type Source = { url: string; assembly: string; limit: number };
export type WindowRequest = Source & {
  region: GenomicRegion;
  visibleRegion: GenomicRegion;
  width: number;
  priority: "visible" | "overview" | "prefetch";
};

/** Only the two newly projected columns cross the worker boundary. */
export type SignalWindow = {
  region: GenomicRegion;
  low: Float32Array;
  high: Float32Array;
  min: number;
  max: number;
  gaps: boolean;
};

export type Work = { id: number; request: WindowRequest } | { cancel: number };
export type Reply = { id: number; data: SignalWindow | null } | { id: number; error: string };
