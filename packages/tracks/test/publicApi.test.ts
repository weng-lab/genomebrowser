import { repeatMaskerModule } from "@weng-lab/genomebrowser-tracks/repeatmasker";
import { bamModule } from "@weng-lab/genomebrowser-tracks/bam";
import { describe, expect, expectTypeOf, it } from "vitest";
import { validateTrackCollection } from "@weng-lab/genomebrowser";
import type { TrackInteraction } from "@weng-lab/genomebrowser";
import type {
  BigWigRecord,
  BigWigSummaryRecord,
  BigWigValueRecord,
} from "@weng-lab/genomic-reader";
import { rulerModule } from "@weng-lab/genomebrowser-tracks/ruler";
import { dynseqModule } from "@weng-lab/genomebrowser-tracks/dynseq";
import type { DynseqConfig, DynseqCreateInput } from "@weng-lab/genomebrowser-tracks/dynseq";
import { clinGenModule } from "@weng-lab/genomebrowser-tracks/clingen";
import { clinVarModule } from "@weng-lab/genomebrowser-tracks/clinvar";
import { firstPartyTrackModules } from "@weng-lab/genomebrowser-tracks";
import { bigBedModule } from "@weng-lab/genomebrowser-tracks/bigbed";
import type { BigBedConfig, BigBedCreateInput } from "@weng-lab/genomebrowser-tracks/bigbed";
import { bigWigModule } from "@weng-lab/genomebrowser-tracks/bigwig";
import type {
  BigWigConfig,
  BigWigCreateInput,
  BigWigData,
} from "@weng-lab/genomebrowser-tracks/bigwig";
import { bulkBedModule } from "@weng-lab/genomebrowser-tracks/bulkbed";
import type { BulkBedConfig, BulkBedCreateInput } from "@weng-lab/genomebrowser-tracks/bulkbed";
import { caveModule } from "@weng-lab/genomebrowser-tracks/cave";
import type { CaveConfig, CaveCreateInput, CaveData } from "@weng-lab/genomebrowser-tracks/cave";
import { ccreBigBedModule } from "@weng-lab/genomebrowser-tracks/ccre";
import { geneModule } from "@weng-lab/genomebrowser-tracks/gene";
import type {
  GeneConfig,
  GeneCreateInput,
  GeneInteraction,
  GeneInteractionTarget,
  GeneTranscript,
} from "@weng-lab/genomebrowser-tracks/gene";
import { methylCModule } from "@weng-lab/genomebrowser-tracks/methylc";
import type {
  MethylCConfig,
  MethylCCreateInput,
  MethylCData,
} from "@weng-lab/genomebrowser-tracks/methylc";
import { condenseSignalRecords } from "@weng-lab/genomebrowser-tracks/shared";
import type { SignalPoint } from "@weng-lab/genomebrowser-tracks/shared";

describe("first-party track package", () => {
  it("exports all pre-bound modules as a ready-made collection", () => {
    expect(firstPartyTrackModules).toEqual([
      rulerModule,
      dynseqModule,
      bigBedModule,
      bigWigModule,
      bulkBedModule,
      caveModule,
      ccreBigBedModule,
      geneModule,
      methylCModule,
      bamModule,
      repeatMaskerModule,
      clinGenModule,
      clinVarModule,
    ]);
    expect(firstPartyTrackModules.map((module) => module.type)).toEqual([
      "ruler",
      "dynseq",
      "bigbed",
      "bigwig",
      "bulkbed",
      "cave",
      "ccre-bigbed",
      "gene",
      "methylc",
      "bam",
      "repeatmasker",
      "clingen",
      "clinvar",
    ]);
    for (const module of firstPartyTrackModules) {
      expect(module.configSchema).toBeDefined();
      expect(module.createInputSchema).toBeDefined();
      expect(module.settingsComponent).toBeTypeOf("function");
      if (module !== rulerModule) {
        expect(module.tooltipComponent).toBeTypeOf("function");
      }
    }
  });

  it("requires a BigBed source when migrating GraphQL collections to Gene", () => {
    const collection = {
      version: 1,
      id: "genes",
      assembly: "GRCh38",
      tracks: [
        {
          type: "transcript",
          base: { id: "genes", title: "Genes" },
          config: { assembly: "GRCh38", version: 40 },
        },
      ],
    };
    expect(() => validateTrackCollection(collection, firstPartyTrackModules)).toThrow(/tracks\.0/);
    collection.tracks[0].type = "gene";
    expect(() => validateTrackCollection(collection, firstPartyTrackModules)).toThrow(/tracks\.0/);
    expect(
      validateTrackCollection(
        {
          ...collection,
          tracks: [
            { type: "gene", base: collection.tracks[0].base, config: { url: "YOUR_URL_HERE" } },
          ],
        },
        firstPartyTrackModules,
      ).tracks[0].type,
    ).toBe("gene");
  });

  it("preserves validated defaults at the package boundary", () => {
    expect(bigBedModule.create(input("bigbed", { url: "YOUR_URL_HERE" }))).toMatchObject({
      base: { height: 12 },
      config: { rowHeight: 12 },
    });
    expect(
      bulkBedModule.create(
        input("bulkbed", { datasets: [{ name: "Dataset", url: "YOUR_URL_HERE" }] }),
      ).config,
    ).toMatchObject({ rowHeight: 12 });
    expect(bigWigModule.create(input("bigwig", { url: "YOUR_URL_HERE" })).config).toMatchObject({
      fillWithZero: false,
      showClampIndicators: true,
      clampIndicatorColor: "#ff0000",
    });
    expect(
      caveModule.create(
        input("cave", { neurotransmitter: "GABA" as const, age: "Adulthood" as const }),
      ).config,
    ).toMatchObject({ topColor: "#000000", bottomColor: "#000000" });
    expect(geneModule.create(input("gene", { url: "YOUR_URL_HERE" })).config).toMatchObject({
      tagColors: [{ tag: "MANE_Select", color: "#000000" }],
      highlightColor: "#000000",
      rowHeight: 12,
    });
  });

  it("derives create-input and validated config types from each module", () => {
    expectTypeOf<DynseqCreateInput>().toEqualTypeOf<Parameters<typeof dynseqModule.create>[0]>();
    expectTypeOf<DynseqConfig>().toEqualTypeOf<
      ReturnType<typeof dynseqModule.validate>["config"]
    >();
    expectTypeOf<BigBedCreateInput>().toEqualTypeOf<Parameters<typeof bigBedModule.create>[0]>();
    expectTypeOf<BigBedConfig>().toEqualTypeOf<
      ReturnType<typeof bigBedModule.validate>["config"]
    >();
    expectTypeOf<BigWigCreateInput>().toEqualTypeOf<Parameters<typeof bigWigModule.create>[0]>();
    expectTypeOf<BigWigConfig>().toEqualTypeOf<
      ReturnType<typeof bigWigModule.validate>["config"]
    >();
    expectTypeOf<BigWigData>().toEqualTypeOf<BigWigRecord[]>();
    expectTypeOf<BulkBedCreateInput>().toEqualTypeOf<Parameters<typeof bulkBedModule.create>[0]>();
    expectTypeOf<BulkBedConfig>().toEqualTypeOf<
      ReturnType<typeof bulkBedModule.validate>["config"]
    >();
    expectTypeOf<CaveCreateInput>().toEqualTypeOf<Parameters<typeof caveModule.create>[0]>();
    expectTypeOf<CaveConfig>().toEqualTypeOf<ReturnType<typeof caveModule.validate>["config"]>();
    expectTypeOf<GeneTranscript["source"]["geneType"]>().toEqualTypeOf<string>();
    expectTypeOf<CaveData>().toEqualTypeOf<{ top: BigWigRecord[]; bottom: BigWigRecord[] }>();
    expectTypeOf<GeneCreateInput>().toEqualTypeOf<Parameters<typeof geneModule.create>[0]>();
    expectTypeOf<GeneConfig>().toEqualTypeOf<ReturnType<typeof geneModule.validate>["config"]>();
    expectTypeOf<GeneInteraction>().toEqualTypeOf<
      TrackInteraction<GeneInteractionTarget, GeneConfig>
    >();
    expectTypeOf<
      Extract<GeneInteractionTarget, { kind: "part" }>["part"]["source"]
    >().toEqualTypeOf<"transcript" | "merged">();
    expectTypeOf<MethylCCreateInput>().toEqualTypeOf<Parameters<typeof methylCModule.create>[0]>();
    expectTypeOf<MethylCConfig>().toEqualTypeOf<
      ReturnType<typeof methylCModule.validate>["config"]
    >();
    expectTypeOf<MethylCData>().toEqualTypeOf<BigWigRecord[][]>();
  });

  it("exposes the shared signal condensation API", () => {
    const records = [{ kind: "value" as const, chromosome: "chr1", start: 0, end: 1, value: 2 }];
    const points: SignalPoint[] = condenseSignalRecords(
      records,
      { chromosome: "chr1", start: 0, end: 1 },
      1,
    );

    expect(points).toEqual([{ x: 0, min: 2, max: 2 }]);
    expectTypeOf(condenseSignalRecords)
      .parameter(0)
      .toEqualTypeOf<readonly (BigWigValueRecord | BigWigSummaryRecord)[]>();
    expectTypeOf(points).toEqualTypeOf<SignalPoint[]>();
  });
});

function input<Type extends string, Config>(type: Type, config: Config) {
  return { base: { id: type, title: type }, config };
}
