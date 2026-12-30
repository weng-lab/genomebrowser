import type { AssemblyDefinition } from "@weng-lab/genomebrowser";
import { expect, it } from "vitest";
import { toolbarSearch } from "../../features/browser/screenSearch";

// The search reads only the assembly's id.
const assembly = (id: string) => ({ id }) as AssemblyDefinition;

it("searches genes, SNPs, cCREs, and coordinates on hg38", () => {
  expect(toolbarSearch(assembly("hg38"))).toMatchObject({
    assembly: "GRCh38",
    queries: ["Gene", "SNP", "cCRE", "Coordinate"],
  });
});

it("leaves SNPs out on mm10, which the lab's SNP search does not cover", () => {
  expect(toolbarSearch(assembly("mm10"))).toMatchObject({
    assembly: "mm10",
    queries: ["Gene", "cCRE", "Coordinate"],
  });
});

it("searches coordinates alone on an assembly the lab's search does not cover", () => {
  expect(toolbarSearch(assembly("hg19"))).toMatchObject({ queries: ["Coordinate"] });
});
