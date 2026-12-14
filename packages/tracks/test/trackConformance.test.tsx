// @vitest-environment jsdom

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
import { clinGenModule, type ClinGenItem } from "@weng-lab/genomebrowser-tracks/clingen";
import { clinVarModule, type ClinVarItem } from "@weng-lab/genomebrowser-tracks/clinvar";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { mountTrack } from "./mountTrack";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

type HeightContract =
  | { kind: "fixed"; initialHeight: number; validHeight: number; invalidHeight: number }
  | {
      kind: "coupled-row";
      initialHeight: number;
      initialRowHeight: number;
      nextRowHeight: number;
      expectedHeightAfterRowEdit: number;
    }
  | {
      kind: "variable-row";
      initialHeight: number;
      initialRowHeight: number;
      nextRowHeight: number;
      readRowHeight: (track: AnyTrackInstance) => number;
    };

type ModuleFixture = {
  createInput: unknown;
  heightContract: HeightContract;
};

const emptyMethylStrand = {
  cpg: { url: "" },
  chg: { url: "" },
  chh: { url: "" },
  depth: { url: "" },
};

const moduleFixtures: Record<(typeof firstPartyTrackModules)[number]["type"], ModuleFixture> = {
  ruler: {
    createInput: { base: { id: "ruler", title: "Ruler", height: 22 }, config: {} },
    heightContract: { kind: "fixed", initialHeight: 22, validHeight: 40, invalidHeight: 10 },
  },
  dynseq: {
    createInput: {
      base: { id: "dynseq", title: "Dynseq", height: 80 },
      config: { url: "https://example.test/signal.bw", twoBitUrl: "https://example.test/ref.2bit" },
    },
    heightContract: { kind: "fixed", initialHeight: 80, validHeight: 96, invalidHeight: 10 },
  },
  bigbed: {
    createInput: {
      base: { id: "bigbed", title: "BigBed", height: 24 },
      config: { url: "https://example.test/peaks.bb", rowHeight: 12 },
    },
    heightContract: {
      kind: "coupled-row",
      initialHeight: 24,
      initialRowHeight: 12,
      nextRowHeight: 15,
      expectedHeightAfterRowEdit: 30,
    },
  },
  bigwig: {
    createInput: {
      base: { id: "bigwig", title: "BigWig", height: 80 },
      config: { url: "https://example.test/signal.bw" },
    },
    heightContract: { kind: "fixed", initialHeight: 80, validHeight: 100, invalidHeight: 10 },
  },
  bulkbed: {
    createInput: {
      base: { id: "bulkbed", title: "BulkBed", height: 24 },
      config: {
        datasets: [{ name: "Dataset A", url: "https://example.test/a.bb" }],
        rowHeight: 12,
      },
    },
    heightContract: {
      kind: "coupled-row",
      initialHeight: 24,
      initialRowHeight: 12,
      nextRowHeight: 15,
      expectedHeightAfterRowEdit: 30,
    },
  },
  cave: {
    createInput: {
      base: { id: "cave", title: "CAVE", height: 35 },
      config: { neurotransmitter: "GABA", age: "Adulthood" },
    },
    heightContract: { kind: "fixed", initialHeight: 35, validHeight: 60, invalidHeight: 10 },
  },
  "ccre-bigbed": {
    createInput: {
      base: { id: "ccre-bigbed", title: "cCRE", height: 24 },
      config: { url: "https://example.test/ccre.bb", rowHeight: 12 },
    },
    heightContract: {
      kind: "coupled-row",
      initialHeight: 24,
      initialRowHeight: 12,
      nextRowHeight: 16,
      expectedHeightAfterRowEdit: 32,
    },
  },
  gene: {
    createInput: {
      base: { id: "gene", title: "Genes", height: 24 },
      config: { url: "https://example.test/genes.bb", rowHeight: 12 },
    },
    heightContract: {
      kind: "coupled-row",
      initialHeight: 24,
      initialRowHeight: 12,
      nextRowHeight: 15,
      expectedHeightAfterRowEdit: 30,
    },
  },
  methylc: {
    createInput: {
      base: { id: "methylc", title: "MethylC", height: 100 },
      config: {
        urls: {
          plusStrand: { ...emptyMethylStrand, cpg: { url: "https://example.test/cpg.bw" } },
          minusStrand: emptyMethylStrand,
        },
      },
    },
    heightContract: { kind: "fixed", initialHeight: 100, validHeight: 120, invalidHeight: 10 },
  },
  bam: {
    createInput: {
      base: { id: "bam", title: "BAM", height: 95 },
      config: {
        url: "https://example.test/reads.bam",
        indexUrl: "https://example.test/reads.bam.bai",
      },
    },
    heightContract: {
      kind: "variable-row",
      initialHeight: 95,
      initialRowHeight: 14,
      nextRowHeight: 18,
      readRowHeight: (track) =>
        (track.config as { alignments: { rowHeight: number } }).alignments.rowHeight,
    },
  },
  repeatmasker: {
    createInput: {
      base: { id: "repeatmasker", title: "RepeatMasker", height: 48 },
      config: {
        sources: {
          standard: "https://example.test/rmsk.bb",
          joined: "https://example.test/bigrmsk.bb",
        },
        rowHeight: 24,
      },
    },
    heightContract: {
      kind: "coupled-row",
      initialHeight: 48,
      initialRowHeight: 24,
      nextRowHeight: 20,
      expectedHeightAfterRowEdit: 40,
    },
  },
  clingen: {
    // 50 rows * 18px + 14px status bar (non-multiple of rowHeight).
    createInput: {
      base: { id: "clingen", title: "ClinGen", height: 914 },
      config: {
        dataset: "clinGenHaplo",
        url: "https://example.test/clingen.bb",
        rowHeight: 18,
      },
    },
    heightContract: {
      kind: "variable-row",
      initialHeight: 914,
      initialRowHeight: 18,
      nextRowHeight: 22,
      readRowHeight: (track) => (track.config as { rowHeight: number }).rowHeight,
    },
  },
  clinvar: {
    // Density graph height (36px) is not a multiple of rowHeight (14px).
    createInput: {
      base: { id: "clinvar", title: "ClinVar", height: 36 },
      config: {
        dataset: "clinvarMain",
        url: "https://example.test/clinvar.bb",
        rowHeight: 14,
      },
    },
    heightContract: {
      kind: "variable-row",
      initialHeight: 36,
      initialRowHeight: 14,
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
});

describe("first-party track conformance", () => {
  it("covers every module registered in firstPartyTrackModules", () => {
    expect(Object.keys(moduleFixtures).toSorted()).toEqual(
      firstPartyTrackModules.map((module) => module.type).toSorted(),
    );
  });

  it.each(firstPartyTrackModules)(
    "$type enforces safe height and row-height settings behavior",
    async (module) => {
      vi.useFakeTimers();
      const fixture = moduleFixtures[module.type];
      const hosted: AnyTrackModule = {
        ...(module as unknown as AnyTrackModule),
        fetch: async () => null,
        render: Object.fromEntries(
          Object.keys(module.render).map((display) => [display, () => null]),
        ),
      };
      const created = hosted.create(fixture.createInput);
      const trackStore = createTrackStore({ modules: [hosted], tracks: [created] });

      await mountSettings(trackStore, created.base.id);

      const titleInput = getInput("Title");
      expect(titleInput.value).toBe(created.base.title);

      const contract = fixture.heightContract;
      if (contract.kind === "fixed") {
        expect(getOptionalInput("Row height")).toBeUndefined();
        const heightInput = getInput("Height");
        expect(heightInput.value).toBe(String(contract.initialHeight));

        updateInput(heightInput, String(contract.invalidHeight));
        expect(heightInput.getAttribute("aria-invalid")).toBe("true");
        act(() => {
          vi.advanceTimersByTime(300);
        });
        expect(trackStore.getState().getTrack(created.base.id)?.base.height).toBe(
          contract.initialHeight,
        );

        updateInput(heightInput, String(contract.validHeight));
        act(() => {
          vi.advanceTimersByTime(300);
        });
        expect(trackStore.getState().getTrack(created.base.id)?.base.height).toBe(
          contract.validHeight,
        );
      } else if (contract.kind === "coupled-row") {
        const heightInput = getInput("Height");
        const rowHeightInput = getInput("Row height");
        expect(heightInput.value).toBe(String(contract.initialHeight));
        expect(rowHeightInput.value).toBe(String(contract.initialRowHeight));

        updateInput(rowHeightInput, "0");
        act(() => {
          vi.advanceTimersByTime(300);
        });
        expect(
          (trackStore.getState().getTrack(created.base.id)?.config as { rowHeight: number })
            .rowHeight,
        ).toBe(contract.initialRowHeight);

        updateInput(rowHeightInput, String(contract.nextRowHeight));
        act(() => {
          vi.advanceTimersByTime(300);
        });
        expect(trackStore.getState().getTrack(created.base.id)).toMatchObject({
          base: { height: contract.expectedHeightAfterRowEdit },
          config: { rowHeight: contract.nextRowHeight },
        });
      } else {
        // Variable-height / multi-mode tracks must never expose a coupled Height field that
        // divides a density graph, squish half-row, or status bar height to corrupt rowHeight.
        expect(getOptionalInput("Height")).toBeUndefined();
        const rowHeightInput = getInput("Row height");
        expect(rowHeightInput.value).toBe(String(contract.initialRowHeight));

        updateInput(rowHeightInput, "0");
        act(() => {
          vi.advanceTimersByTime(300);
        });
        const afterInvalid = trackStore.getState().getTrack(created.base.id)!;
        expect(contract.readRowHeight(afterInvalid)).toBe(contract.initialRowHeight);
        expect(afterInvalid.base.height).toBe(contract.initialHeight);

        updateInput(rowHeightInput, String(contract.nextRowHeight));
        act(() => {
          vi.advanceTimersByTime(300);
        });
        const afterValid = trackStore.getState().getTrack(created.base.id)!;
        expect(contract.readRowHeight(afterValid)).toBe(contract.nextRowHeight);
        expect(afterValid.base.height).toBe(contract.initialHeight);
      }
    },
  );
});

describe("interactive feature accessibility and event contract", () => {
  const region = { chromosome: "chr1", start: 0, end: 100 };
  const visibleRegion = { chromosome: "chr1", start: 0, end: 50 };

  const interactiveCases: {
    name: string;
    mount: (interaction: {
      onClick: (item: unknown) => void;
      onHover: (item: unknown) => void;
      onLeave: (item: unknown) => void;
    }) => ReturnType<typeof mountTrack>;
  }[] = [
    {
      name: "bigbed",
      mount: (interaction) => {
        const rows: BigBedRow[] = [
          { chromosome: "chr1", start: 10, end: 30, name: "Peak 1", fields: [] },
          { chromosome: "chr1", start: 70, end: 90, name: "Overscan peak", fields: [] },
        ];
        return mountTrack({
          module: bigBedModule,
          track: {
            base: { id: "bb", title: "BigBed", display: "squish" },
            config: { url: "https://example.test/peaks.bb", rowHeight: 12 },
          },
          interaction,
          data: rows,
          region,
          visibleRegion,
          width: 200,
        });
      },
    },
    {
      name: "ccre-bigbed",
      mount: (interaction) => {
        const rows: CcreBigBedRow[] = [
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
        ];
        return mountTrack({
          module: ccreBigBedModule,
          track: {
            base: { id: "ccre", title: "cCRE", display: "dense" },
            config: { url: "https://example.test/ccre.bb", rowHeight: 12 },
          },
          interaction,
          data: rows,
          region,
          visibleRegion,
          width: 200,
        });
      },
    },
    {
      name: "bulkbed",
      mount: (interaction) => {
        const rows: BulkBedData = [
          [
            {
              chromosome: "chr1",
              start: 10,
              end: 30,
              name: "Bulk feature",
              datasetName: "Dataset A",
              fields: [],
            },
            {
              chromosome: "chr1",
              start: 70,
              end: 90,
              name: "Overscan bulk feature",
              datasetName: "Dataset A",
              fields: [],
            },
          ],
        ];
        return mountTrack({
          module: bulkBedModule,
          track: {
            base: { id: "bulk", title: "BulkBed" },
            config: {
              datasets: [{ name: "Dataset A", url: "https://example.test/a.bb" }],
              rowHeight: 12,
            },
          },
          interaction,
          data: rows,
          region,
          visibleRegion,
          width: 200,
        });
      },
    },
    {
      name: "clingen",
      mount: (interaction) => {
        const items: ClinGenItem[] = [
          {
            dataset: "clinGenHaplo",
            chromosome: "chr1",
            start: 10,
            end: 30,
            name: "BRCA1",
            score: 0,
            strand: ".",
            thickStart: 10,
            thickEnd: 30,
            reserved: "rgb(255,0,0)",
            color: "rgb(255,0,0)",
            fields: [],
            url: "https://example.test/clingen/BRCA1",
            geneSymbol: "BRCA1",
            geneId: "HGNC:1100",
            cytoBand: "17q21.31",
            dateLastEvaluated: "2024-01-01",
            _omimID: "113705",
            _omimDesc: "Breast cancer",
            haploScore: "3",
            haploDescription: "Sufficient evidence for dosage pathogenicity",
            PMID1: "12345678",
            PMID2: "",
            PMID3: "",
            PMID4: "",
            PMID5: "",
            PMID6: "",
            _mouseOver: "BRCA1",
            mondoID: "MONDO:0700268",
          },
          {
            dataset: "clinGenHaplo",
            chromosome: "chr1",
            start: 70,
            end: 90,
            name: "OVERSCAN",
            score: 0,
            strand: ".",
            thickStart: 70,
            thickEnd: 90,
            reserved: "rgb(255,0,0)",
            color: "rgb(255,0,0)",
            fields: [],
            url: "https://example.test/clingen/OVERSCAN",
            geneSymbol: "OVERSCAN",
            geneId: "HGNC:1101",
            cytoBand: "17q21.31",
            dateLastEvaluated: "2024-01-01",
            _omimID: "",
            _omimDesc: "",
            haploScore: "3",
            haploDescription: "Sufficient evidence",
            PMID1: "",
            PMID2: "",
            PMID3: "",
            PMID4: "",
            PMID5: "",
            PMID6: "",
            _mouseOver: "OVERSCAN",
            mondoID: "",
          },
        ];
        return mountTrack({
          module: clinGenModule,
          track: {
            base: { id: "clingen", title: "ClinGen", display: "pack" },
            config: {
              dataset: "clinGenHaplo",
              url: "https://example.test/clingen.bb",
              rowHeight: 18,
            },
          },
          interaction,
          data: items,
          region,
          visibleRegion,
          width: 200,
        });
      },
    },
    {
      name: "clinvar",
      mount: (interaction) => {
        const baseRecord = {
          chromosome: "chr1",
          score: 0,
          strand: "." as const,
          thickStart: 10,
          thickEnd: 30,
          reserved: "rgb(255,0,0)",
          fields: [] as string[],
          blockCount: 1,
          blockSizes: [20],
          chromStarts: [0],
          origName: "NM_000001:c.1A>G",
          clinSign: "Pathogenic",
          reviewStatus: "criteria provided",
          type: "single nucleotide variant",
          geneId: "1",
          molConseq: "missense variant",
          snpId: "rs1",
          nsvId: "",
          rcvAcc: "RCV000001",
          testedInGtr: "N",
          phenotypeList: "Example disease",
          phenotype: "",
          origin: "germline",
          assembly: "GRCh38",
          cytogenetic: "1p36",
          _jsonHgvsTable: "{}",
          _hgvsProt: "",
          numSubmit: "1",
          lastEval: "2024-01-01",
          guidelines: "",
          otherIds: "",
          _mouseOver: "Pathogenic variant",
          vcfDesc: "",
          somImpactDesc: "",
          oncogenDesc: "",
          aggrGermClass: "Pathogenic",
          aggrSomClassImpact: "",
          aggrSomClassOnc: "",
          _clinSignCode: "PG",
          _originCode: "GERM",
          _allTypeCode: "SUBST",
          _varLen: 20,
          _starCount: 2,
          _variantId: 1001,
          _dbVarSsvId: "",
          vcvId: "VCV000001001",
          _vcvIdVersion: "1",
          _label: "rs1",
        };
        const items: Extract<ClinVarItem, { kind: "variant" }>[] = [
          {
            kind: "variant",
            ...baseRecord,
            start: 10,
            end: 30,
            name: "rs1",
          },
          {
            kind: "variant",
            ...baseRecord,
            start: 70,
            end: 90,
            thickStart: 70,
            thickEnd: 90,
            name: "rs2",
            _variantId: 1002,
            _label: "rs2",
          },
        ];
        return mountTrack({
          module: clinVarModule,
          track: {
            base: { id: "clinvar", title: "ClinVar", display: "pack" },
            config: {
              dataset: "clinvarMain",
              url: "https://example.test/clinvar.bb",
              rowHeight: 14,
            },
          },
          interaction,
          data: { kind: "variants", records: items },
          region,
          visibleRegion,
          width: 200,
        });
      },
    },
  ];

  it.each(interactiveCases)(
    "$name exposes accessible focusable visible features with keyboard, click, and tooltip parity",
    async ({ mount }) => {
      const onClick = vi.fn<(item: unknown) => void>();
      const onHover = vi.fn<(item: unknown) => void>();
      const onLeave = vi.fn<(item: unknown) => void>();
      const view = await mount({ onClick, onHover, onLeave });

      // Only the visible feature (not the overscan-only feature) should be keyboard-focusable.
      const buttons = [...view.content.querySelectorAll('[role="button"]')];
      expect(buttons).toHaveLength(1);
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
});

async function mountSettings(trackStore: ReturnType<typeof createTrackStore>, trackId: string) {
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

function getOptionalInput(label: string) {
  return Array.from(container?.querySelectorAll<HTMLInputElement>("input") ?? []).find(
    (candidate) =>
      Array.from(candidate.labels ?? []).some(
        (element) => element.textContent?.replace("*", "").trim() === label,
      ),
  );
}

function getInput(label: string) {
  const input = getOptionalInput(label);
  if (!input) throw new Error(`Could not find input labeled ${label}`);
  return input;
}

function updateInput(input: HTMLInputElement, value: string) {
  const valueSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  if (!valueSetter) throw new Error("Input value setter is unavailable");
  act(() => {
    valueSetter.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
