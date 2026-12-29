import type { BamRecord } from "@weng-lab/genomebrowser-tracks/bam";

export const splicedReads: BamRecord[] = [1100, 1120].map((start, index) => ({
  chromosome: "chr1",
  start,
  end: start + 100,
  readName: `read${index}`,
  flags: index === 0 ? 0 : 16,
  strand: index === 0 ? "+" : "-",
  mappingQuality: 60,
  sequence: "A".repeat(100),
  phredQualities: null,
  cigar: [
    { op: "M", length: 30, sequenceOffset: 0, referenceOffset: 0 },
    { op: "N", length: 40, sequenceOffset: 30, referenceOffset: 30 },
    { op: "M", length: 30, sequenceOffset: 30, referenceOffset: 70 },
  ],
  mate: null,
  templateLength: 0,
}));
