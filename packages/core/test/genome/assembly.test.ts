import { describe, expect, it } from "vitest";
import { ce11, createAssemblyDefinition, dm6, hg38, mm10, tair10 } from "../../src/lib";

describe("createAssemblyDefinition", () => {
  it.each([
    ["empty id", { id: "", chromosomes: { chr1: 1 } }, /id must be a non-empty string/],
    ["empty chromosome map", { id: "custom", chromosomes: {} }, /must not be empty/],
    ["empty chromosome name", { id: "custom", chromosomes: { "": 1 } }, /names must not be empty/],
    ["zero length", { id: "custom", chromosomes: { chr1: 0 } }, /positive safe integer/],
    ["fractional length", { id: "custom", chromosomes: { chr1: 1.5 } }, /positive safe integer/],
    [
      "unsafe integer length",
      { id: "custom", chromosomes: { chr1: Number.MAX_SAFE_INTEGER + 1 } },
      /positive safe integer/,
    ],
  ])("rejects an invalid definition with %s", (_name, definition, message) => {
    expect(() => createAssemblyDefinition(definition)).toThrow(message);
  });

  it("snapshots and freezes definitions", () => {
    const chromosomes: Record<string, number> = { chr1: 100 };
    const input = { id: "hg38", chromosomes };
    const assembly = createAssemblyDefinition(input);

    chromosomes.chr1 = 200;
    chromosomes.chr2 = 300;
    input.id = "changed";

    expect(assembly).toEqual({ id: "hg38", chromosomes: { chr1: 100 } });
    expect(Object.isFrozen(assembly)).toBe(true);
    expect(Object.isFrozen(assembly.chromosomes)).toBe(true);
    expect(() => Object.assign(assembly.chromosomes, { chr1: 400 })).toThrow(TypeError);
  });

  it("snapshots only own chromosome keys into a prototype-free dictionary", () => {
    const chromosomes = Object.create({ inheritedChromosome: 200 }) as Record<string, number>;
    chromosomes.chr1 = 100;
    const assembly = createAssemblyDefinition({ id: "own-keys", chromosomes });

    expect(Object.getPrototypeOf(assembly.chromosomes)).toBeNull();
    expect(Object.keys(assembly.chromosomes)).toEqual(["chr1"]);
    expect(assembly.chromosomes.inheritedChromosome).toBeUndefined();
    expect(assembly.chromosomes.toString).toBeUndefined();
  });

  it("keeps prototype-related chromosome names as safe own keys", () => {
    const chromosomes = Object.create(null) as Record<string, number>;
    chromosomes.__proto__ = 25;
    Object.defineProperty(chromosomes, "constructor", {
      value: 50,
      enumerable: true,
      writable: true,
      configurable: true,
    });

    const assembly = createAssemblyDefinition({ id: "prototype-names", chromosomes });

    expect(Object.getPrototypeOf(assembly.chromosomes)).toBeNull();
    expect(Object.keys(assembly.chromosomes)).toEqual(["__proto__", "constructor"]);
    expect(assembly.chromosomes.__proto__).toBe(25);
    expect(assembly.chromosomes.constructor).toBe(50);
  });
});

describe("built-in assembly definitions", () => {
  function mammal(autosomes: number) {
    return [
      ...Array.from({ length: autosomes }, (_, index) => `chr${index + 1}`),
      "chrX",
      "chrY",
      "chrM",
    ];
  }

  it.each([
    ["hg38", hg38, mammal(22), "chr1", 248_956_422],
    ["mm10", mm10, mammal(19), "chr19", 61_431_566],
    [
      "ce11",
      ce11,
      ["chrI", "chrII", "chrIII", "chrIV", "chrV", "chrX", "chrM"],
      "chrV",
      20_924_180,
    ],
    [
      "dm6",
      dm6,
      ["chr2L", "chr2R", "chr3L", "chr3R", "chr4", "chrX", "chrY", "chrM"],
      "chr3R",
      32_079_331,
    ],
    [
      "tair10",
      tair10,
      ["Chr1", "Chr2", "Chr3", "Chr4", "Chr5", "ChrM", "ChrC"],
      "Chr5",
      26_975_502,
    ],
  ] as const)(
    "has the canonical chromosome names and representative length for %s",
    (id, assembly, names, chromosome, length) => {
      expect(assembly.id).toBe(id);
      expect(Object.keys(assembly.chromosomes)).toEqual(names);
      expect(assembly.chromosomes[chromosome]).toBe(length);
    },
  );
});
