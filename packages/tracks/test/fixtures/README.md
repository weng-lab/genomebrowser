# Track fixtures

`bigRmskExample.bb` is the UCSC hg38 RepeatMasker example, retrieved from
https://users.wenglab.org/niship/bigRmskExample.bb on 2026-10-28. Its original
source and BED9+5 schema are documented at
https://genome.ucsc.edu/goldenPath/help/bigRmsk.html. Tests serve its bytes
locally through mocked HTTP range responses and make no external requests.

## Browser data

The [track browser](../browser/) uses tiny synthetic files on a 12,000-base `chr1`. Intervals here are zero-based and half-open.

- `reads.bam` and `reads.bam.bai` were written and indexed with pysam 0.24.1. All reads contain A bases with Phred 30 and MAPQ 60.
  - `read0`, `read1` and `read2` start at 100, 120 and 180 with CIGAR `30M`. Only `read1` is on the reverse strand.
  - `read3`, `read4` and `read5` start at 1100 with CIGAR `30M40N30M`. Two forward reads and one reverse read support the same junction at [1130, 1170).
- `sparse.bw` was written with pyBigWig 0.3.30 and `maxZooms=0`. It contains a measured zero on [0, 25) and scores 1, 2, 3 and 4 on successive bases in [150, 154). Every other base is missing.

The [fixture server](../browser/vite.config.ts) also reuses the reader package's BigWig and BigBed examples and builds a masked 2bit reference, transcripts and overlapping peaks in memory.
