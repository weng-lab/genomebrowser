import { afterEach, expect, it, vi } from "vitest";
import { checkBamFiles } from "@weng-lab/genomebrowser-tracks/bam";
import { checkBigBedFiles } from "@weng-lab/genomebrowser-tracks/bigbed";
import { checkBigWigFiles } from "@weng-lab/genomebrowser-tracks/bigwig";
import { checkCcreBigBedFiles } from "@weng-lab/genomebrowser-tracks/ccre";
import { checkDynseqFiles } from "@weng-lab/genomebrowser-tracks/dynseq";
import { checkGeneFiles } from "@weng-lab/genomebrowser-tracks/gene";
import { checkMethylCFiles, type MethylCUrls } from "@weng-lab/genomebrowser-tracks/methylc";
import {
  TrackFileError,
  type TrackFileCheckOptions,
  type TrackFileErrorCode,
} from "@weng-lab/genomebrowser-tracks/shared";
import { readerFixture, serveRanges, twoBitFixture } from "../fixtures/rangeHost";

afterEach(() => vi.unstubAllGlobals());

const bigWig = readerFixture("bigwig/basic.bw");
const bed6 = readerFixture("bigbed/basic.bb");
const bam = readerFixture("bam/bamExample.bam");
const bai = readerFixture("bam/bamExample.bam.bai");
const twoBit = twoBitFixture();

// A copy of the BED6 fixture whose header declares other column counts, standing in for the
// layouts of other BigBed files. Checks read only the header.
function bigBedWithColumns(fieldCount: number, definedFieldCount: number) {
  const bytes = bed6.slice();
  const view = new DataView(bytes.buffer);
  view.setUint16(32, fieldCount, true);
  view.setUint16(34, definedFieldCount, true);
  return bytes;
}

type HostedFiles = Record<string, Uint8Array | number>;

const url = "https://example.test/data/file";
const indexUrl = `${url}.bai`;
const twoBitUrl = "https://example.test/hg38.2bit";

// A methylC track's channel URLs: those given, and empty for the rest.
function methylCUrls(given: { [Strand in keyof MethylCUrls]?: Record<string, string> }) {
  const strand = (urls: Record<string, string> = {}) => ({
    cpg: { url: urls.cpg ?? "" },
    chg: { url: urls.chg ?? "" },
    chh: { url: urls.chh ?? "" },
    depth: { url: urls.depth ?? "" },
  });
  return { plusStrand: strand(given.plusStrand), minusStrand: strand(given.minusStrand) };
}
const cpgPlus = `${url}.cpg.plus.bw`;
const cpgMinus = `${url}.cpg.minus.bw`;
const chgMinus = `${url}.chg.minus.bw`;

function failure(code: TrackFileErrorCode, field: string, status?: number) {
  return { error: expect.objectContaining({ code, field, status }) };
}

// Each row is a file someone might add as a track of some type, and whether that track can read it.
it.each<{ added: string; files: HostedFiles; check: () => Promise<unknown>; outcome: unknown }>([
  // All formats use the same URL and transport error mapping.
  {
    added: "a missing BigWig file",
    files: { [url]: 404 },
    check: () => checkBigWigFiles({ url }),
    outcome: failure("UNREACHABLE", "url", 404),
  },
  {
    added: "a BigBed host that ignores range requests",
    files: { [url]: 200 },
    check: () => checkBigBedFiles({ url }),
    outcome: failure("NO_RANGE_SUPPORT", "url", 200),
  },
  {
    added: "an unreachable cCRE host",
    files: {},
    check: () => checkCcreBigBedFiles({ url }),
    outcome: failure("UNREACHABLE", "url"),
  },
  {
    added: "a relative gene URL",
    files: {},
    check: () => checkGeneFiles({ url: "data/file" }),
    outcome: failure("INVALID_URL", "url"),
  },
  {
    added: "a relative BAM URL with a valid index URL",
    files: { [indexUrl]: bai },
    check: () => checkBamFiles({ url: "data/file", indexUrl }),
    outcome: failure("INVALID_URL", "url"),
  },
  {
    added: "a BigWig file as BigWig",
    files: { [url]: bigWig },
    check: () => checkBigWigFiles({ url }),
    outcome: { url },
  },
  {
    added: "a BigWig file cut off after its header",
    files: { [url]: bigWig.slice(0, 64) },
    check: () => checkBigWigFiles({ url }),
    outcome: failure("UNREADABLE", "url", 416),
  },
  {
    added: "a BigBed file as BigWig",
    files: { [url]: bed6 },
    check: () => checkBigWigFiles({ url }),
    outcome: failure("UNREADABLE", "url"),
  },
  {
    added: "a BED6 file as BigBed",
    files: { [url]: bed6 },
    check: () => checkBigBedFiles({ url }),
    outcome: { url, bedSchema: "bed6" },
  },
  {
    added: "a bed3+3 file as BigBed",
    files: { [url]: bigBedWithColumns(6, 3) },
    check: () => checkBigBedFiles({ url }),
    outcome: { url, bedSchema: "bed3" },
  },
  {
    added: "a BigBed file that declares no standard columns as BigBed",
    files: { [url]: bigBedWithColumns(6, 0) },
    check: () => checkBigBedFiles({ url }),
    outcome: { url, bedSchema: "bed3" },
  },
  {
    added: "a BED12 file as BigBed",
    files: { [url]: bigBedWithColumns(12, 12) },
    check: () => checkBigBedFiles({ url }),
    outcome: { url, bedSchema: "bed9" },
  },
  {
    added: "a BED6 file as BigBed read as BED4",
    files: { [url]: bed6 },
    check: () => checkBigBedFiles({ url, bedSchema: "bed4" }),
    outcome: { url, bedSchema: "bed4" },
  },
  {
    added: "a bed3+3 file as BigBed read as BED6",
    files: { [url]: bigBedWithColumns(6, 3) },
    check: () => checkBigBedFiles({ url, bedSchema: "bed6" }),
    outcome: { url, bedSchema: "bed6" },
  },
  {
    added: "a BED6 file as BigBed read as BED9",
    files: { [url]: bed6 },
    check: () => checkBigBedFiles({ url, bedSchema: "bed9" }),
    outcome: failure("UNREADABLE", "url"),
  },
  {
    added: "a BigGenePred file as gene",
    files: { [url]: bigBedWithColumns(20, 12) },
    check: () => checkGeneFiles({ url }),
    outcome: { url },
  },
  {
    added: "a BED6 file as gene",
    files: { [url]: bed6 },
    check: () => checkGeneFiles({ url }),
    outcome: failure("UNREADABLE", "url"),
  },
  {
    added: "a cCRE (bed9+1) file as cCRE",
    files: { [url]: bigBedWithColumns(10, 9) },
    check: () => checkCcreBigBedFiles({ url }),
    outcome: { url },
  },
  {
    added: "a cCRE file that declares its BED9 columns custom (bed3+7) as cCRE",
    files: { [url]: bigBedWithColumns(10, 3) },
    check: () => checkCcreBigBedFiles({ url }),
    outcome: { url },
  },
  {
    added: "a BED9 file as cCRE",
    files: { [url]: bigBedWithColumns(9, 9) },
    check: () => checkCcreBigBedFiles({ url }),
    outcome: failure("UNREADABLE", "url"),
  },
  {
    added: "a BAM file and its index as BAM",
    files: { [url]: bam, [indexUrl]: bai },
    check: () => checkBamFiles({ url, indexUrl }),
    outcome: { url, indexUrl },
  },
  {
    added: "a BAM file given as its own index",
    files: { [url]: bam },
    check: () => checkBamFiles({ url, indexUrl: url }),
    outcome: failure("UNREADABLE", "indexUrl"),
  },
  {
    added: "a BAM file whose index is missing",
    files: { [url]: bam, [indexUrl]: 404 },
    check: () => checkBamFiles({ url, indexUrl }),
    outcome: failure("UNREACHABLE", "indexUrl", 404),
  },
  {
    added: "a BigWig file as BAM",
    files: { [url]: bigWig, [indexUrl]: bai },
    check: () => checkBamFiles({ url, indexUrl }),
    outcome: failure("UNREADABLE", "url"),
  },
  {
    added: "a BAM file, its index, and a 2bit reference as BAM",
    files: { [url]: bam, [indexUrl]: bai, [twoBitUrl]: twoBit },
    check: () => checkBamFiles({ url, indexUrl, sequenceUrl: twoBitUrl }),
    outcome: { url, indexUrl, sequenceUrl: twoBitUrl },
  },
  {
    added: "a BAM file whose 2bit reference is missing",
    files: { [url]: bam, [indexUrl]: bai, [twoBitUrl]: 404 },
    check: () => checkBamFiles({ url, indexUrl, sequenceUrl: twoBitUrl }),
    outcome: failure("UNREACHABLE", "sequenceUrl", 404),
  },
  {
    added: "a BigWig file and a 2bit reference as dynseq",
    files: { [url]: bigWig, [twoBitUrl]: twoBit },
    check: () => checkDynseqFiles({ url, twoBitUrl }),
    outcome: { url, twoBitUrl },
  },
  {
    added: "a BigWig file given as its own 2bit reference",
    files: { [url]: bigWig },
    check: () => checkDynseqFiles({ url, twoBitUrl: url }),
    outcome: failure("UNREADABLE", "twoBitUrl"),
  },
  {
    added: "a dynseq 2bit reference on a host that ignores range requests",
    files: { [url]: bigWig, [twoBitUrl]: 200 },
    check: () => checkDynseqFiles({ url, twoBitUrl }),
    outcome: failure("NO_RANGE_SUPPORT", "twoBitUrl", 200),
  },
  {
    added: "a 2bit file as dynseq",
    files: { [url]: twoBit, [twoBitUrl]: twoBit },
    check: () => checkDynseqFiles({ url, twoBitUrl }),
    outcome: failure("UNREADABLE", "url"),
  },
  {
    added: "methylC CpG BigWig files for both strands",
    files: { [cpgPlus]: bigWig, [cpgMinus]: bigWig },
    check: () =>
      checkMethylCFiles({
        urls: methylCUrls({ plusStrand: { cpg: cpgPlus }, minusStrand: { cpg: cpgMinus } }),
      }),
    outcome: {
      urls: methylCUrls({ plusStrand: { cpg: cpgPlus }, minusStrand: { cpg: cpgMinus } }),
    },
  },
  {
    added: "a methylC track with no channel URLs",
    files: {},
    check: () => checkMethylCFiles({ urls: methylCUrls({}) }),
    outcome: failure("INVALID_URL", "urls"),
  },
  {
    added: "a methylC track whose minus-strand CHG file is missing",
    files: { [cpgPlus]: bigWig, [chgMinus]: 404 },
    check: () =>
      checkMethylCFiles({
        urls: methylCUrls({ plusStrand: { cpg: cpgPlus }, minusStrand: { chg: chgMinus } }),
      }),
    outcome: failure("UNREACHABLE", "urls.minusStrand.chg.url", 404),
  },
  {
    added: "a methylC track with two failing files, reporting the first channel's",
    files: { [cpgPlus]: bed6, [chgMinus]: 404 },
    check: () =>
      checkMethylCFiles({
        urls: methylCUrls({ plusStrand: { cpg: cpgPlus }, minusStrand: { chg: chgMinus } }),
      }),
    outcome: failure("UNREADABLE", "urls.plusStrand.cpg.url"),
  },
])("checks $added", async ({ files, check, outcome }) => {
  // BAI indexes are downloaded in full.
  serveRanges((url) => files[url], { allowWholeFiles: true });

  const result = await check().catch((error: unknown) => {
    if (!(error instanceof TrackFileError)) throw error;
    return { error };
  });

  expect(result).toEqual(outcome);
});

const checks = [
  {
    track: "BigWig",
    check: (url: string, options: TrackFileCheckOptions) => checkBigWigFiles({ url }, options),
  },
  {
    track: "BigBed",
    check: (url: string, options: TrackFileCheckOptions) => checkBigBedFiles({ url }, options),
  },
  {
    track: "gene",
    check: (url: string, options: TrackFileCheckOptions) => checkGeneFiles({ url }, options),
  },
  {
    track: "cCRE",
    check: (url: string, options: TrackFileCheckOptions) => checkCcreBigBedFiles({ url }, options),
  },
  {
    track: "BAM",
    check: (url: string, options: TrackFileCheckOptions) =>
      checkBamFiles({ url, indexUrl: `${url}.bai` }, options),
  },
  {
    track: "dynseq",
    check: (url: string, options: TrackFileCheckOptions) =>
      checkDynseqFiles({ url, twoBitUrl }, options),
  },
  {
    track: "methylC",
    check: (url: string, options: TrackFileCheckOptions) =>
      checkMethylCFiles({ urls: methylCUrls({ plusStrand: { cpg: url, chg: url } }) }, options),
  },
];

it.each(checks)(
  "rejects with the signal's reason when a $track check is aborted",
  async ({ check }) => {
    // A host that does not answer, so the check is still waiting when it is aborted.
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(
        (_input, init) =>
          new Promise((_resolve, reject) => {
            init?.signal?.addEventListener("abort", () => reject(init.signal!.reason));
          }),
      ),
    );
    const controller = new AbortController();
    const reason = new DOMException("Check timed out", "AbortError");

    const checking = check(url, { signal: controller.signal });
    controller.abort(reason);

    await expect(checking).rejects.toBe(reason);
  },
);
