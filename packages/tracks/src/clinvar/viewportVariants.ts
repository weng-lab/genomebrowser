import type { GenomicRegion } from "@weng-lab/genomebrowser";
import type { ClinVarVariant } from "./fetch";
import { overlapsClinVar } from "./filters";

const maxOverscanRecords = 1000;

export function indexClinVarVariants(records: ClinVarVariant[]) {
  // Distance to a viewport is ordered by decreasing end on the left and increasing
  // start on the right. Build those orders once, and retain source order for ties.
  const indexed = records.map((record, order) => ({ record, order }));
  return {
    records,
    byEnd: indexed.toSorted((a, b) => b.record.end - a.record.end || a.order - b.order),
    byStart: indexed.toSorted((a, b) => a.record.start - b.record.start || a.order - b.order),
  };
}

type VariantIndex = ReturnType<typeof indexClinVarVariants>;

export function partitionClinVarVariants(index: VariantIndex, viewport: GenomicRegion) {
  const visible: ClinVarVariant[] = [];
  const outside: ClinVarVariant[] = [];
  for (const record of index.records) {
    if (overlapsClinVar(record, viewport)) {
      visible.push(record);
    } else {
      outside.push(record);
    }
  }
  return { visible, outside };
}

export function nearestClinVarOverscan(
  index: VariantIndex,
  outside: ClinVarVariant[],
  viewport: GenomicRegion,
) {
  if (outside.length <= maxOverscanRecords) {
    return outside;
  }
  const eligible = new Set(outside);
  let left = index.byEnd.findIndex(({ record }) => record.end <= viewport.start);
  let right = index.byStart.findIndex(({ record }) => record.start >= viewport.end);
  const nearest: ClinVarVariant[] = [];

  while (nearest.length < maxOverscanRecords) {
    const a = index.byEnd[left];
    const b = index.byStart[right];
    if (!a && !b) {
      break;
    }
    const delta = a && b ? viewport.start - a.record.end - (b.record.start - viewport.end) : 0;
    const useLeft = a && (!b || delta < 0 || (delta === 0 && a.order < b.order));
    const next = useLeft ? index.byEnd[left++] : index.byStart[right++];
    // Includes point insertions anchored to a viewport edge, already in visible.
    if (eligible.has(next.record)) {
      nearest.push(next.record);
    }
  }
  return nearest;
}
