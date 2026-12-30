import { hg38 } from "@weng-lab/genomebrowser";
import { expect, it } from "vitest";
import { regionFromText } from "../../features/browser/regions/regions";

const read = (text: string) => regionFromText(text, hg38);

it("reads one-based coordinates pasted whole, with or without commas", () => {
  const region = { ok: true, region: { chromosome: "chr11", start: 5_225_000, end: 5_305_000 } };
  expect(read("chr11:5,225,001-5,305,000")).toEqual(region);
  expect(read("chr11:5,225,001\u20135,305,000")).toEqual(region);
  expect(read("chr11:5,225,001\u20145,305,000")).toEqual(region);
  expect(read("chr11:5,225,001\u22125,305,000")).toEqual(region);
  expect(read(" chr11:5225001-5305000 ")).toEqual(region);
  expect(read("chr11 : 5,225,001 - 5,305,000")).toEqual(region);
  // Three BED fields, as copied from a BED file, are zero-based already.
  expect(read("chr11\t5225000\t5305000")).toEqual(region);
  // A chromosome's name may be typed in any case.
  expect(read("CHR11:5,225,001-5,305,000")).toEqual(region);
  expect(read("chrx:1-10")).toMatchObject({ ok: true, region: { chromosome: "chrX" } });
  // One position is one base.
  expect(read("chr11:10")).toMatchObject({ ok: true, region: { start: 9, end: 10 } });
});

it("refuses text that is not coordinates instead of reading other ones", () => {
  for (const typed of ["", "5,225,001-5,305,000", "chr11:5,2,250,001-5,305,000", "chr11:0-10"])
    expect(read(typed)).toEqual({
      ok: false,
      error: "Enter coordinates like chr11:5,225,001-5,305,000",
    });
  expect(read("chr11:10-9")).toMatchObject({ ok: false });
  // Positions too large to count exactly.
  expect(read("chr11\t1\t99999999999999999999")).toEqual({
    ok: false,
    error: "Enter coordinates like chr11:5,225,001-5,305,000",
  });
});

it("refuses chromosomes the assembly lacks and coordinates beyond the chromosome", () => {
  expect(read("chrZ:1-10")).toEqual({ ok: false, error: "chrZ is not a chromosome in hg38" });
  expect(read("chr11\t10\t10")).toEqual({ ok: false, error: "End must be after start" });
  const length = hg38.chromosomes.chr11;
  expect(read(`chr11:1-${length}`)).toMatchObject({ ok: true });
  expect(read(`chr11:1-${length + 1}`)).toEqual({
    ok: false,
    error: `Coordinates must be within chr11, which runs from 1 to ${length.toLocaleString("en-US")}`,
  });
  // A BED start before the chromosome begins is outside it too.
  expect(read("chr11\t-5\t100")).toMatchObject({
    error: expect.stringMatching(/^Coordinates must be within chr11/),
  });
  expect(read(`chr11:${length + 1}-${length + 2}`)).toMatchObject({
    error: expect.stringMatching(/^Coordinates must be within chr11/),
  });
});

it("ignores case only for a name the assembly lacks, and only when one chromosome matches", () => {
  const assembly = {
    ...hg38,
    chromosomes: { chr1: 1000, CHR1: 1000, chrUn_a: 1000, chrUN_A: 1000 },
  };
  const chromosomeOf = (text: string) => {
    const result = regionFromText(text, assembly);
    return result.ok ? result.region.chromosome : result.error;
  };
  // A name the assembly has is never read as another that differs in case.
  expect(chromosomeOf("CHR1\t10\t20")).toBe("CHR1");
  expect(chromosomeOf("chr1:11-20")).toBe("chr1");
  // Two chromosomes match chrun_a ignoring case, so it names neither.
  expect(chromosomeOf("chrun_a:11-20")).toBe("chrun_a is not a chromosome in hg38");
});
