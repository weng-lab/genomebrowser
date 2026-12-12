import { expectTypeOf, it } from "vitest";
import type { GenomicFile, GenomicRecord, GenomicRegion } from "../src/lib";

it("accepts existing readers that require a strand on the query region", () => {
  type StrandedRegion = GenomicRegion & { strand: "+" | "-" };
  const reader = {
    read(region: StrandedRegion) {
      return Promise.resolve([region]);
    },
  };
  expectTypeOf(reader).toMatchTypeOf<GenomicFile<GenomicRecord>>();
});
