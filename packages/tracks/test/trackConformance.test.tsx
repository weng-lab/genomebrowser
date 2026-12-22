// @vitest-environment jsdom

import { readFileSync } from "node:fs";
import { URL as NodeURL } from "node:url";
import {
  createBrowserStore,
  createTrackStore,
  GenomeBrowser,
  hg38,
  type AnyTrackInstance,
  type AnyTrackModule,
} from "@weng-lab/genomebrowser";
import { firstPartyTrackModules } from "@weng-lab/genomebrowser-tracks";
import { bigBedModule, type BigBedRow } from "@weng-lab/genomebrowser-tracks/bigbed";
import { bulkBedModule, type BulkBedData } from "@weng-lab/genomebrowser-tracks/bulkbed";
import { ccreBigBedModule, type CcreBigBedRow } from "@weng-lab/genomebrowser-tracks/ccre";
import { clinGenModule, createClinGenTrackSet } from "@weng-lab/genomebrowser-tracks/clingen";
import { clinVarModule, createClinVarTrackSet } from "@weng-lab/genomebrowser-tracks/clinvar";
import { createDbSnpTrackSet, dbSnpModule } from "@weng-lab/genomebrowser-tracks/dbsnp";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { clinGenFiles, serveClinGen } from "./fixtures/clingen";
import { mountTrack } from "./mountTrack";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

type HeightContract =
  | { kind: "fixed"; validHeight: number }
  | { kind: "coupled-row"; nextRowHeight: number; expectedHeight: number }
  | {
      kind: "variable-row";
      nextRowHeight: number;
      readRowHeight: (track: AnyTrackInstance) => number;
    };

const emptyStrand = { cpg: { url: "" }, chg: { url: "" }, chh: { url: "" }, depth: { url: "" } };

const settingsFixtures: Record<
  (typeof firstPartyTrackModules)[number]["type"],
  { input: unknown; contract: HeightContract }
> = {
  ruler: {
    input: { base: { id: "ruler", title: "Ruler", height: 22 }, config: {} },
    contract: { kind: "fixed", validHeight: 40 },
  },
  dynseq: {
    input: {
      base: { id: "dynseq", title: "Dynseq", height: 80 },
      config: { url: "https://example.test/signal.bw", twoBitUrl: "https://example.test/ref.2bit" },
    },
    contract: { kind: "fixed", validHeight: 96 },
  },
  bigbed: {
    input: {
      base: { id: "bigbed", title: "BigBed", height: 24 },
      config: { url: "https://example.test/peaks.bb", rowHeight: 12 },
    },
    contract: { kind: "coupled-row", nextRowHeight: 15, expectedHeight: 30 },
  },
  bigwig: {
    input: {
      base: { id: "bigwig", title: "BigWig", height: 80 },
      config: { url: "https://example.test/signal.bw" },
    },
    contract: { kind: "fixed", validHeight: 100 },
  },
  "bigwig-signal": {
    input: {
      base: { id: "score", title: "BigWig signal", height: 50 },
      config: {
        assembly: "hg38",
        sources: [
          { id: "score", label: "Score", url: "https://example.test/score.bw", color: "#000000" },
        ],
      },
    },
    contract: { kind: "fixed", validHeight: 100 },
  },
  bulkbed: {
    input: {
      base: { id: "bulkbed", title: "BulkBed", height: 24 },
      config: {
        datasets: [{ name: "Dataset A", url: "https://example.test/a.bb" }],
        rowHeight: 12,
      },
    },
    contract: { kind: "coupled-row", nextRowHeight: 15, expectedHeight: 30 },
  },
  cave: {
    input: {
      base: { id: "cave", title: "CAVE", height: 35 },
      config: { neurotransmitter: "GABA", age: "Adulthood" },
    },
    contract: { kind: "fixed", validHeight: 60 },
  },
  "ccre-bigbed": {
    input: {
      base: { id: "ccre-bigbed", title: "cCRE", height: 24 },
      config: { url: "https://example.test/ccre.bb", rowHeight: 12 },
    },
    contract: { kind: "coupled-row", nextRowHeight: 16, expectedHeight: 32 },
  },
  gene: {
    input: {
      base: { id: "gene", title: "Genes", height: 24 },
      config: { url: "https://example.test/genes.bb", rowHeight: 12 },
    },
    contract: { kind: "coupled-row", nextRowHeight: 15, expectedHeight: 30 },
  },
  methylc: {
    input: {
      base: { id: "methylc", title: "MethylC", height: 100 },
      config: {
        urls: {
          plusStrand: { ...emptyStrand, cpg: { url: "https://example.test/cpg.bw" } },
          minusStrand: emptyStrand,
        },
      },
    },
    contract: { kind: "fixed", validHeight: 120 },
  },
  bam: {
    input: {
      base: { id: "bam", title: "BAM", height: 95 },
      config: {
        url: "https://example.test/reads.bam",
        indexUrl: "https://example.test/reads.bam.bai",
      },
    },
    contract: {
      kind: "variable-row",
      nextRowHeight: 18,
      readRowHeight: (track) =>
        (track.config as { alignments: { rowHeight: number } }).alignments.rowHeight,
    },
  },
  hgnc: {
    input: {
      base: { id: "hgnc", title: "HGNC" },
      config: { url: "https://example.test/hgnc.bb", rowHeight: 14 },
    },
    contract: {
      kind: "variable-row",
      nextRowHeight: 20,
      readRowHeight: (track) => (track.config as { rowHeight: number }).rowHeight,
    },
  },
  "ucsc-annotations": {
    input: {
      base: { id: "gaps", title: "Gaps" },
      config: { dataset: "gap", url: "https://example.test/gap.bb", rowHeight: 14 },
    },
    contract: {
      kind: "variable-row",
      nextRowHeight: 20,
      readRowHeight: (track) => (track.config as { rowHeight: number }).rowHeight,
    },
  },
  repeatmasker: {
    input: {
      base: { id: "repeatmasker", title: "RepeatMasker", height: 48 },
      config: {
        sources: {
          standard: "https://example.test/rmsk.bb",
          joined: "https://example.test/bigrmsk.bb",
        },
        rowHeight: 24,
      },
    },
    contract: { kind: "coupled-row", nextRowHeight: 20, expectedHeight: 40 },
  },
  clingen: {
    // 50 rows * 18px + 14px status bar (non-multiple of rowHeight).
    input: {
      base: { id: "clingen", title: "ClinGen", height: 914 },
      config: { dataset: "clinGenHaplo", url: "https://example.test/clingen.bb", rowHeight: 18 },
    },
    contract: {
      kind: "variable-row",
      nextRowHeight: 22,
      readRowHeight: (track) => (track.config as { rowHeight: number }).rowHeight,
    },
  },
  clinvar: {
    // Density graph height (36px) is not a multiple of rowHeight (14px).
    input: {
      base: { id: "clinvar", title: "ClinVar", height: 36 },
      config: { dataset: "clinvarMain", url: "https://example.test/clinvar.bb", rowHeight: 14 },
    },
    contract: {
      kind: "variable-row",
      nextRowHeight: 16,
      readRowHeight: (track) => (track.config as { rowHeight: number }).rowHeight,
    },
  },
  dbsnp: {
    // Density graph height (40px) is not a multiple of rowHeight (14px).
    input: {
      base: { id: "dbsnp", title: "dbSNP", height: 40 },
      config: { dataset: "dbSnp155", url: "https://example.test/dbSnp155.bb", rowHeight: 14 },
    },
    contract: {
      kind: "variable-row",
      nextRowHeight: 16,
      readRowHeight: (track) => (track.config as { rowHeight: number }).rowHeight,
    },
  },
  dgv: {
    input: {
      base: { id: "dgv", title: "DGV Structural Variation", height: 14 },
      config: { url: "https://example.test/dgvMerged.bb", dataset: "dgvMerged", rowHeight: 14 },
    },
    contract: {
      kind: "variable-row",
      nextRowHeight: 16,
      readRowHeight: (track) => (track.config as { rowHeight: number }).rowHeight,
    },
  },
  gnomad: {
    input: {
      base: { id: "gnomad", title: "gnomAD" },
      config: { url: "https://example.test/gnomad.bb", dataset: "gnomadExomesVariantsV4_1" },
    },
    contract: {
      kind: "variable-row",
      nextRowHeight: 16,
      readRowHeight: (track) => (track.config as { rowHeight: number }).rowHeight,
    },
  },
  "problematic-regions": {
    input: {
      base: { id: "encBlacklist", title: "ENCODE Blacklist V2", height: 14 },
      config: {
        url: "https://example.test/encBlacklist.bb",
        dataset: "encBlacklist",
        rowHeight: 14,
      },
    },
    contract: {
      kind: "variable-row",
      nextRowHeight: 16,
      readRowHeight: (track) => (track.config as { rowHeight: number }).rowHeight,
    },
  },
  gwas: {
    input: {
      base: { id: "gwas", title: "GWAS Catalog", height: 34 },
      config: { url: "https://example.test/gwasCatalog.bb", rowHeight: 14 },
    },
    contract: {
      kind: "variable-row",
      nextRowHeight: 16,
      readRowHeight: (track) => (track.config as { rowHeight: number }).rowHeight,
    },
  },
};

let container: HTMLDivElement | undefined;
let root: Root | undefined;

afterEach(async () => {
  await act(async () => root?.unmount());
  container?.remove();
  container = undefined;
  root = undefined;
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("first-party track conformance", () => {
  it("classifies every module in firstPartyTrackModules", () => {
    expect(Object.keys(settingsFixtures).toSorted()).toEqual(
      firstPartyTrackModules.map((module) => module.type).toSorted(),
    );
  });

  it.each(firstPartyTrackModules)(
    "$type enforces safe height and row-height settings",
    async (module) => {
      vi.useFakeTimers();
      const { input, contract } = settingsFixtures[module.type];
      const hosted: AnyTrackModule = {
        ...(module as unknown as AnyTrackModule),
        fetch: async () => null,
        render: Object.fromEntries(
          Object.keys(module.render).map((display) => [display, () => null]),
        ),
      };
      const created = hosted.create(input);
      const trackStore = createTrackStore({ modules: [hosted], tracks: [created] });
      await openSettingsFor(trackStore, created.base.id);

      if (contract.kind === "fixed") {
        expect(findInput("Row height")).toBeUndefined();
        commitNumber(requireInput("Height"), contract.validHeight);
        expect(trackStore.getState().getTrack(created.base.id)?.base.height).toBe(
          contract.validHeight,
        );
      } else if (contract.kind === "coupled-row") {
        expect(requireInput("Height")).toBeDefined();
        commitNumber(requireInput("Row height"), contract.nextRowHeight);
        expect(trackStore.getState().getTrack(created.base.id)).toMatchObject({
          base: { height: contract.expectedHeight },
          config: { rowHeight: contract.nextRowHeight },
        });
      } else {
        // Variable-height tracks must not expose a coupled Height field that corrupts rowHeight.
        expect(findInput("Height")).toBeUndefined();
        commitNumber(requireInput("Row height"), contract.nextRowHeight);
        const updated = trackStore.getState().getTrack(created.base.id)!;
        expect(contract.readRowHeight(updated)).toBe(contract.nextRowHeight);
        expect(updated.base.height).toBe(created.base.height);
      }
    },
  );
});

describe("interactive feature accessibility and event contract", () => {
  const region = { chromosome: "chr1", start: 0, end: 100 };
  const visibleRegion = { chromosome: "chr1", start: 0, end: 50 };
  const clinvarMainBytes = new Uint8Array(
    readFileSync(new NodeURL("./fixtures/clinvar/clinvarMain.bb", import.meta.url)),
  );
  const dbSnpBytes = new Uint8Array(
    readFileSync(new NodeURL("./fixtures/dbsnp/dbSnp155.bb", import.meta.url)),
  );

  type Interaction = {
    onClick: (item: unknown) => void;
    onHover: (item: unknown) => void;
    onLeave: (item: unknown) => void;
  };

  const cases: {
    name: string;
    mount: (interaction: Interaction) => ReturnType<typeof mountTrack>;
  }[] = [
    {
      name: "bigbed",
      mount: (interaction) =>
        mountTrack({
          module: bigBedModule,
          track: {
            base: { id: "bb", title: "BigBed", display: "squish" },
            config: { url: "https://example.test/peaks.bb", rowHeight: 12 },
          },
          interaction,
          data: [
            { chromosome: "chr1", start: 10, end: 30, name: "Peak 1", fields: [] },
            { chromosome: "chr1", start: 70, end: 90, name: "Overscan", fields: [] },
          ] satisfies BigBedRow[],
          region,
          visibleRegion,
          width: 200,
        }),
    },
    {
      name: "ccre-bigbed",
      mount: (interaction) =>
        mountTrack({
          module: ccreBigBedModule,
          track: {
            base: { id: "ccre", title: "cCRE", display: "dense" },
            config: { url: "https://example.test/ccre.bb", rowHeight: 12 },
          },
          interaction,
          data: [
            {
              chromosome: "chr1",
              start: 10,
              end: 30,
              name: "EH38E0000001",
              score: 0,
              strand: ".",
              thickStart: 10,
              thickEnd: 30,
              color: "rgb(255,0,0)",
              accession: "EH38E0000001",
              ccreClass: "PLS",
              group: "PLS",
              fields: [],
            },
            {
              chromosome: "chr1",
              start: 70,
              end: 90,
              name: "EH38E0000002",
              score: 0,
              strand: ".",
              thickStart: 70,
              thickEnd: 90,
              color: "rgb(255,205,0)",
              accession: "EH38E0000002",
              ccreClass: "dELS",
              group: "dELS",
              fields: [],
            },
          ] satisfies CcreBigBedRow[],
          region,
          visibleRegion,
          width: 200,
        }),
    },
    {
      name: "bulkbed",
      mount: (interaction) =>
        mountTrack({
          module: bulkBedModule,
          track: {
            base: { id: "bulk", title: "BulkBed" },
            config: {
              datasets: [{ name: "Dataset A", url: "https://example.test/a.bb" }],
              rowHeight: 12,
            },
          },
          interaction,
          data: [
            [
              { chromosome: "chr1", start: 10, end: 30, name: "Visible", fields: [] },
              { chromosome: "chr1", start: 70, end: 90, name: "Overscan", fields: [] },
            ],
          ] satisfies BulkBedData,
          region,
          visibleRegion,
          width: 200,
        }),
    },
    {
      name: "clingen",
      mount: (interaction) => {
        serveClinGen();
        const { base, config } = createClinGenTrackSet().tracks[0];
        return mountTrack({
          module: clinGenModule,
          track: { base: { ...base, display: "pack" }, config },
          interaction,
          region: { chromosome: "chr17", start: 43_000_000, end: 43_100_000 },
          assembly: hg38,
          width: 400,
        });
      },
    },
    {
      name: "clinvar",
      mount: (interaction) => {
        serveClinGen({ ...clinGenFiles, clinvarMain: clinvarMainBytes });
        const { base, config } = createClinVarTrackSet().tracks[0];
        return mountTrack({
          module: clinVarModule,
          track: { base: { ...base, display: "pack" }, config },
          interaction,
          region: { chromosome: "chr17", start: 43_049_999, end: 43_051_000 },
          assembly: hg38,
          width: 400,
        });
      },
    },
    {
      name: "dbsnp",
      mount: (interaction) => {
        serveClinGen({ ...clinGenFiles, dbSnp155: dbSnpBytes });
        const { base, config } = createDbSnpTrackSet().tracks[0];
        return mountTrack({
          module: dbSnpModule,
          track: { base: { ...base, display: "pack" }, config },
          interaction,
          region: { chromosome: "chr19", start: 44_908_499, end: 44_909_500 },
          assembly: hg38,
          width: 400,
        });
      },
    },
  ];

  it.each(cases)(
    "$name gives visible interactive features focus, keyboard, click, and tooltip parity",
    async ({ mount }) => {
      const onClick = vi.fn<(item: unknown) => void>();
      const onHover = vi.fn<(item: unknown) => void>();
      const onLeave = vi.fn<(item: unknown) => void>();
      const view = await mount({ onClick, onHover, onLeave });

      const buttons = [...view.content.querySelectorAll('[role="button"]')];
      expect(buttons.length).toBeGreaterThanOrEqual(1);
      const feature = buttons[0];
      expect(feature.getAttribute("tabindex")).toBe("0");
      expect(feature.getAttribute("aria-label")?.trim()).toBeTruthy();

      expect(await view.hover(feature)).not.toBe("");
      expect(onHover).toHaveBeenCalledTimes(1);

      await view.settle(() =>
        feature.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })),
      );
      expect(onClick).toHaveBeenCalledTimes(1);
      expect(view.tooltip).toBeNull();

      expect(await view.hover(feature)).not.toBe("");
      await view.settle(() =>
        feature.dispatchEvent(new KeyboardEvent("keydown", { key: " ", bubbles: true })),
      );
      expect(onClick).toHaveBeenCalledTimes(2);
      expect(view.tooltip).toBeNull();

      await view.click(feature);
      expect(onClick).toHaveBeenCalledTimes(3);

      await view.leave(feature);
      expect(onLeave).toHaveBeenCalledTimes(1);
    },
  );

  it("omits button focus semantics on hover-only BigBed tracks without onClick", async () => {
    const view = await mountTrack({
      module: bigBedModule,
      track: {
        base: { id: "bb-hover", title: "BigBed", display: "dense" },
        config: { url: "https://example.test/peaks.bb", rowHeight: 12 },
      },
      data: [{ chromosome: "chr1", start: 10, end: 30, name: "Peak 1", fields: [] }],
      region,
      width: 200,
    });

    expect(view.content.querySelectorAll('[role="button"]')).toHaveLength(0);
    expect(view.content.querySelectorAll("[tabindex]")).toHaveLength(0);
    const rect = view.content.querySelectorAll("rect")[1];
    expect(await view.hover(rect)).toContain("Peak 1");
  });
});

async function openSettingsFor(trackStore: ReturnType<typeof createTrackStore>, trackId: string) {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => {
    root?.render(
      <GenomeBrowser
        sizing="fixed"
        browserStore={createBrowserStore({
          assembly: hg38,
          region: { chromosome: "chr1", start: 0, end: 10 },
        })}
        trackStore={trackStore}
      />,
    );
    await Promise.resolve();
    await Promise.resolve();
  });
  const title = trackStore.getState().getTrack(trackId)!.base.title;
  const opener = container.querySelector(`button[aria-label="Actions for track ${title}"]`);
  if (opener) {
    await act(async () => opener.dispatchEvent(new MouseEvent("click", { bubbles: true })));
  }
  const button = document.querySelector(`button[aria-label="Settings for ${title}"]`);
  if (!button) throw new Error(`Missing settings for ${title}`);
  await act(async () => button.dispatchEvent(new MouseEvent("click", { bubbles: true })));
}

function findInput(label: string) {
  return Array.from(container?.querySelectorAll<HTMLInputElement>("input") ?? []).find(
    (candidate) =>
      Array.from(candidate.labels ?? []).some(
        (element) => element.textContent?.replace("*", "").trim() === label,
      ),
  );
}

function requireInput(label: string) {
  const input = findInput(label);
  if (!input) throw new Error(`Could not find input labeled ${label}`);
  return input;
}

function commitNumber(input: HTMLInputElement, value: number) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  if (!setter) throw new Error("Input value setter is unavailable");
  act(() => {
    setter.call(input, String(value));
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  act(() => {
    vi.advanceTimersByTime(300);
  });
}
