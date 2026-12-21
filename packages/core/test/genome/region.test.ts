import { describe, expect, expectTypeOf, it } from "vitest";
import {
  createAssemblyDefinition,
  formatDisplayRegion,
  normalizeRegion,
  parseDisplayRegion,
  parseRegion,
  type GenomicRegion,
  type RegionResult,
} from "../../src/lib";

describe("parseRegion", () => {
  it("exposes a string-only public parsing facade", () => {
    expectTypeOf(parseRegion).parameter(0).toEqualTypeOf<string>();
    expectTypeOf<ReturnType<typeof parseRegion>>().toEqualTypeOf<GenomicRegion>();
    expect(() => parseRegion({ chromosome: "chr1", start: 1, end: 2 } as never)).toThrow(
      /expected a string/,
    );
  });

  it.each([
    ["colon-and-dash", "chr12:53372922-53423700", "chr12", 53372922, 53423700],
    ["colon-and-dash with commas", "chr12:53,372,922-53,423,700", "chr12", 53372922, 53423700],
    ["en dash separator", "chr12:53,372,922\u201353,423,700", "chr12", 53372922, 53423700],
    ["em dash separator", "chr12:53,372,922\u201453,423,700", "chr12", 53372922, 53423700],
    ["minus sign separator", "chr12:53,372,922\u221253,423,700", "chr12", 53372922, 53423700],
    ["tab-delimited", "chr12\t53372922\t53423700", "chr12", 53372922, 53423700],
    ["varied whitespace", " chr12 \t 53,372,922   53,423,700\n", "chr12", 53372922, 53423700],
    ["punctuation whitespace", " chr12 \t:  1,000 \n-\t2,000 ", "chr12", 1000, 2000],
    ["chromosome case", "ChrX:10-20", "ChrX", 10, 20],
    ["signed coordinates", "chr1:-10-20", "chr1", -10, 20],
    ["signed coordinates with en dash", "chr1:-10\u201320", "chr1", -10, 20],
    ["signed whitespace fields", "chr1 -10 +20", "chr1", -10, 20],
  ])("parses %s input", (_name, input, chromosome, start, end) => {
    expect(parseRegion(input)).toEqual({ chromosome, start, end });
  });

  it.each([
    ["empty input", ""],
    ["missing separator", "chr1:100"],
    ["too many whitespace fields", "chr1 100 200 extra"],
    ["dash syntax mixed with fields", "chr1 100-200"],
    ["colon syntax mixed with fields", "chr1:100 200"],
    ["multiple colons", "chr1:100:200-300"],
    ["decimal coordinate", "chr1:1.5-2"],
    ["malformed thousands separator", "chr1:1,00-2,000"],
    ["whitespace in locus chromosome", "chr 1:100-200"],
  ])("rejects structurally malformed or ambiguous %s", (_name, input) => {
    expect(() => parseRegion(input)).toThrow(/Invalid region string: expected/);
  });

  it("defers assembly and interval validity to normalization", () => {
    expect(parseRegion("Unknown:200-100")).toEqual({
      chromosome: "Unknown",
      start: 200,
      end: 100,
    });
    expect(parseRegion(`chr1:0-${"9".repeat(400)}`)).toEqual({
      chromosome: "chr1",
      start: 0,
      end: Number.POSITIVE_INFINITY,
    });
  });
});

describe("display regions", () => {
  it.each([
    ["first base", { chromosome: "chr1", start: 0, end: 1 }, "chr1:1-1"],
    [
      "grouped digits",
      { chromosome: "chr12", start: 53372921, end: 53423700 },
      "chr12:53,372,922-53,423,700",
    ],
  ])("round-trips %s through one-based text", (_name, region, text) => {
    expect(formatDisplayRegion(region)).toBe(text);
    expect(parseDisplayRegion(text)).toEqual(region);
  });

  it("formats without digit grouping on request", () => {
    expect(
      formatDisplayRegion(
        { chromosome: "chr12", start: 53372921, end: 53423700 },
        { grouping: false },
      ),
    ).toBe("chr12:53372922-53423700");
  });

  it.each([
    ["hyphen-minus", "chr11:5,225,001-5,305,000"],
    ["en dash", "chr11:5,225,001\u20135,305,000"],
    ["em dash", "chr11:5,225,001\u20145,305,000"],
    ["minus sign", "chr11:5,225,001\u22125,305,000"],
    ["en dash with surrounding whitespace", "chr11 : 5,225,001 \u2013 5,305,000"],
  ])("parses %s range separators", (_name, input) => {
    expect(parseDisplayRegion(input)).toEqual({
      chromosome: "chr11",
      start: 5225000,
      end: 5305000,
    });
  });

  it.each([
    ["a single position", "chr1:101"],
    ["an equal start and end", "chr1:101-101"],
  ])("selects exactly one base from %s", (_name, input) => {
    expect(parseDisplayRegion(input)).toEqual({ chromosome: "chr1", start: 100, end: 101 });
  });

  it("reads three whitespace-delimited fields as zero-based BED coordinates", () => {
    expect(parseDisplayRegion("chr12\t53372922\t53423700")).toEqual({
      chromosome: "chr12",
      start: 53372922,
      end: 53423700,
    });
  });

  it("selects whole chromosomes that normalize without clamping", () => {
    const assembly = createAssemblyDefinition({ id: "test", chromosomes: { chr1: 100 } });
    expect(normalizeRegion(parseDisplayRegion("chr1:1-100"), assembly)).toEqual({
      ok: true,
      region: { chromosome: "chr1", start: 0, end: 100 },
      clamped: false,
    });
    expect(normalizeRegion(parseDisplayRegion("chr1:100"), assembly)).toMatchObject({
      ok: true,
      region: { start: 99, end: 100 },
    });
    expect(normalizeRegion(parseDisplayRegion("chr1:101"), assembly)).toMatchObject({
      ok: false,
      code: "OUTSIDE_CHROMOSOME",
    });
  });

  it.each([
    ["a zero start", "chr1:0-100", /positions start at 1/],
    ["a reversed interval", "chr1:200-100", /end must not precede start/],
    ["a signed start", "chr1:-10-20", /expected "chromosome:start-end"/],
    ["a missing end", "chr1:100-", /expected "chromosome:start-end"/],
    ["a missing end after an en dash", "chr1:100\u2013", /expected "chromosome:start-end"/],
    ["a malformed thousands separator", "chr1:1,00-2,000", /expected "chromosome:start-end"/],
  ])("rejects %s", (_name, input, message) => {
    expect(() => parseDisplayRegion(input)).toThrow(message);
  });
});

describe("normalizeRegion", () => {
  const assembly = createAssemblyDefinition({
    id: "test",
    chromosomes: { chr1: 100, Chr1: 50 },
  });

  it.each([
    ["interior interval", { chromosome: "chr1", start: 10, end: 20 }, 10, 20, false],
    ["exact chromosome bounds", { chromosome: "chr1", start: 0, end: 100 }, 0, 100, false],
    ["first base", { chromosome: "chr1", start: 0, end: 1 }, 0, 1, false],
    ["lower partial overlap", { chromosome: "chr1", start: -10, end: 20 }, 0, 20, true],
    ["upper partial overlap", { chromosome: "chr1", start: 90, end: 120 }, 90, 100, true],
    ["both boundaries", { chromosome: "chr1", start: -10, end: 120 }, 0, 100, true],
  ] as const)("normalizes %s", (_name, region, start, end, clamped) => {
    const result = normalizeRegion(region, assembly);

    expect(result).toEqual({
      ok: true,
      region: { chromosome: "chr1", start, end },
      clamped,
    });
    expectTypeOf(result).toEqualTypeOf<RegionResult>();
  });

  it("uses exact, case-sensitive chromosome lookup", () => {
    expect(normalizeRegion({ chromosome: "Chr1", start: 0, end: 50 }, assembly)).toEqual({
      ok: true,
      region: { chromosome: "Chr1", start: 0, end: 50 },
      clamped: false,
    });
    expect(normalizeRegion({ chromosome: "CHR1", start: 0, end: 10 }, assembly)).toMatchObject({
      ok: false,
      code: "UNKNOWN_CHROMOSOME",
      error: expect.stringMatching(/CHR1.*assembly "test"/),
    });
  });

  it.each([
    ["invalid start", { chromosome: "unknown", start: Number.NaN, end: 10 }, "INVALID_COORDINATE"],
    [
      "invalid end",
      { chromosome: "unknown", start: 0, end: Number.MAX_SAFE_INTEGER + 1 },
      "INVALID_COORDINATE",
    ],
    ["reversed interval", { chromosome: "unknown", start: 20, end: 10 }, "REVERSED_REGION"],
    ["zero-width interval", { chromosome: "unknown", start: 10, end: 10 }, "ZERO_WIDTH_REGION"],
  ] as const)("reports %s before unknown chromosome lookup", (_name, region, code) => {
    expect(normalizeRegion(region, assembly)).toMatchObject({ ok: false, code });
  });

  it.each([
    ["empty chromosome", { chromosome: "", start: 0, end: 10 }, "INVALID_REGION"],
    ["missing start", { chromosome: "chr1", end: 10 }, "INVALID_COORDINATE"],
    ["fractional start", { chromosome: "chr1", start: 1.5, end: 10 }, "INVALID_COORDINATE"],
    ["fractional end", { chromosome: "chr1", start: 1, end: 10.5 }, "INVALID_COORDINATE"],
    ["touching before", { chromosome: "chr1", start: -10, end: 0 }, "OUTSIDE_CHROMOSOME"],
    ["touching after", { chromosome: "chr1", start: 100, end: 110 }, "OUTSIDE_CHROMOSOME"],
  ] as const)("rejects %s", (_name, region, code) => {
    expect(normalizeRegion(region as GenomicRegion, assembly)).toMatchObject({ ok: false, code });
  });

  it.each([
    ["null", null],
    ["array", []],
    ["string", "chr1:0-10"],
  ])("rejects a malformed %s region object", (_name, region) => {
    expect(normalizeRegion(region as unknown as GenomicRegion, assembly)).toMatchObject({
      ok: false,
      code: "INVALID_REGION",
      error: expect.stringMatching(/must be an object/),
    });
  });
});
