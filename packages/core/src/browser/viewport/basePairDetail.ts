import { use, useSyncExternalStore } from "react";
import { TrackRuntime } from "../../modules/trackRuntimeState";
import { BrowserContext } from "../state/browserContextState";

// Logical SVG units: text and cells scale together. A two-unit buffer prevents
// small resizes near the boundary from repeatedly switching representations.
const ENTER_PIXELS_PER_BASE = 8;
const EXIT_PIXELS_PER_BASE = 6;

export function basePairDetailVisible(
  eligible: boolean,
  width: number,
  span: number,
  wasVisible: boolean,
): boolean {
  return eligible && width / span >= (wasVisible ? EXIT_PIXELS_PER_BASE : ENTER_PIXELS_PER_BASE);
}

/** Browser-level eligibility; individual tracks still need a suitable display and data. */
export type BasePairDetailStatus = Readonly<{
  reason: "ready" | "viewport" | "width";
  /** Span that satisfies both the bp cutoff and width entry guard, or null if one base cannot fit. */
  zoomTargetBases: number | null;
  /** Maximum span that fits readable letters at this mounted width. */
  maxReadableBases: number;
}>;

export function getBasePairDetailStatus(
  visible: boolean,
  eligible: boolean,
  width: number,
  maxVisibleBases: number,
): BasePairDetailStatus {
  const target = Math.min(maxVisibleBases, Math.floor(width / ENTER_PIXELS_PER_BASE));
  return {
    reason: visible ? "ready" : eligible ? "width" : "viewport",
    zoomTargetBases: target >= 1 ? target : null,
    maxReadableBases: Math.max(0, Math.floor(width / ENTER_PIXELS_PER_BASE)),
  };
}

/** The hosting browser's shared, width-buffered decision to draw base-pair detail. */
export function useBasePairDetail(): boolean {
  const source = use(BrowserContext)?.dataController;
  if (!source) throw new Error("useBasePairDetail must be used within a GenomeBrowser");
  const id = use(TrackRuntime)?.id;
  const snapshot = () => source.getBasePairDetail(id);
  return useSyncExternalStore(source.subscribe, snapshot, snapshot);
}

/** Explain the shared gate and obtain a zoom target using the actual mounted plot width. */
export function useBasePairDetailStatus(): BasePairDetailStatus {
  const source = use(BrowserContext)?.dataController;
  if (!source) throw new Error("useBasePairDetailStatus must be used within a GenomeBrowser");
  const id = use(TrackRuntime)?.id;
  const snapshot = () => source.getBasePairDetailStatus(id);
  return useSyncExternalStore(source.subscribe, snapshot, snapshot);
}
