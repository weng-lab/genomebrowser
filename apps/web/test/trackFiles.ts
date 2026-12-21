import { readFileSync } from "node:fs";
import { join } from "node:path";

function fixture(path: string) {
  return new Uint8Array(
    readFileSync(join(import.meta.dirname, "../../../packages/reader/test/fixtures", path)),
  );
}

/** A little-endian 2bit file holding one sequence, chr1, of 12 bases. */
function twoBitFile() {
  const bytes = new Uint8Array(60);
  const view = new DataView(bytes.buffer);
  const uint = (at: number, value: number) => view.setUint32(at, value, true);
  uint(0, 0x1a412743);
  uint(8, 1);
  bytes[16] = 4;
  bytes.set(new TextEncoder().encode("chr1"), 17);
  uint(21, 25);
  uint(25, 12);
  bytes.set([0x1b, 0x1b, 0x1b], 57);
  return bytes;
}

/** Track files from the reader package's fixtures, as the bytes a test host serves. */
export const trackFiles = {
  bigWig: fixture("bigwig/basic.bw"),
  bed6: fixture("bigbed/basic.bb"),
  bam: fixture("bam/bamExample.bam"),
  bai: fixture("bam/bamExample.bam.bai"),
  twoBit: twoBitFile(),
};

/** The 2bit reference a dynseq track reads by default on hg38. */
export const hg38TwoBit = "https://hgdownload.soe.ucsc.edu/goldenPath/hg38/bigZips/hg38.2bit";

/**
 * A copy of the BED6 fixture whose header declares other column counts, standing in for BigBed
 * files of other layouts, such as gene and cCRE files. Adding a track reads only the header.
 */
export function bigBedWithColumns(fieldCount: number, definedFieldCount: number) {
  const bytes = trackFiles.bed6.slice();
  const view = new DataView(bytes.buffer);
  view.setUint16(32, fieldCount, true);
  view.setUint16(34, definedFieldCount, true);
  return bytes;
}
