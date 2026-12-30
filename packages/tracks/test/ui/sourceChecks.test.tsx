// @vitest-environment jsdom

import type { TrackMutationResult } from "@weng-lab/genomebrowser";
import { bamModule } from "@weng-lab/genomebrowser-tracks/bam";
import { bigBedModule } from "@weng-lab/genomebrowser-tracks/bigbed";
import { bigWigModule } from "@weng-lab/genomebrowser-tracks/bigwig";
import { bulkBedModule } from "@weng-lab/genomebrowser-tracks/bulkbed";
import { ccreBigBedModule } from "@weng-lab/genomebrowser-tracks/ccre";
import { clinGenModule } from "@weng-lab/genomebrowser-tracks/clingen";
import { clinVarModule } from "@weng-lab/genomebrowser-tracks/clinvar";
import { dbSnpModule } from "@weng-lab/genomebrowser-tracks/dbsnp";
import { dgvModule } from "@weng-lab/genomebrowser-tracks/dgv";
import { dynseqModule } from "@weng-lab/genomebrowser-tracks/dynseq";
import { geneModule } from "@weng-lab/genomebrowser-tracks/gene";
import { gwasModule } from "@weng-lab/genomebrowser-tracks/gwas";
import { hgncModule } from "@weng-lab/genomebrowser-tracks/hgnc";
import { methylCModule } from "@weng-lab/genomebrowser-tracks/methylc";
import { repeatMaskerModule } from "@weng-lab/genomebrowser-tracks/repeatmasker";
import { rulerModule } from "@weng-lab/genomebrowser-tracks/ruler";
import { ucscAnnotationModule } from "@weng-lab/genomebrowser-tracks/ucsc-annotations";
import { act, type ComponentType } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import type { z } from "zod";
import * as clinGen from "../../src/clingen/schema";
import * as clinVar from "../../src/clinvar/schema";
import { dbSnpFieldNames } from "../../src/dbsnp/schema";
import * as dgv from "../../src/dgv/schema";
import { gwasBedSchema } from "../../src/gwas/schema";
import { hgncFeatureSchema } from "../../src/hgnc/schema";
import { bigRmskSchema } from "../../src/repeatmasker/joined/schema";
import { standardRepeatMaskerSchema } from "../../src/repeatmasker/standard/schema";
import { bigBedFieldNames } from "../../src/shared/autoSql";
import * as ucsc from "../../src/ucsc-annotations/schema";
import { singleRecordBigBed } from "../fixtures/bigBed";
import { readerFixture, serveRanges, twoBitFixture } from "../fixtures/rangeHost";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

const bigWig = readerFixture("bigwig/basic.bw");
const bed6 = readerFixture("bigbed/basic.bb");
const bam = readerFixture("bam/bamExample.bam");
const bai = readerFixture("bam/bamExample.bam.bai");
const twoBit = twoBitFixture();

/** A BigBed file with these columns, declared in its AutoSQL. */
function columns(names: readonly string[], standardColumns: number) {
  return singleRecordBigBed(
    names.slice(3).map(() => "0"),
    { standardColumns, autoSql: names.map((name) => `string ${name};`).join("\n") },
  );
}
const layout = (schema: z.ZodObject, standardColumns: number) =>
  columns(bigBedFieldNames(schema), standardColumns);

const numbered = (count: number) => Array.from({ length: count }, (_, index) => `c${index}`);

type FormProps = {
  track: object;
  displayOptions: string[];
  updateTrack: (update: object) => TrackMutationResult;
  showSources?: boolean;
};
type Form = {
  name: string;
  module: { settingsComponent?: unknown; create: (input: never) => object };
  config: object;
  /** The field's label, and a file its track can read. */
  label: string;
  reads: Uint8Array;
  /** The config patch for fields other than the primary URL. */
  expected?: object;
};

const kept = "https://example.test/kept";
const right = "https://example.test/right";
const channel = { url: "" };
const strand = { cpg: { url: kept }, chg: channel, chh: channel, depth: channel };

const forms: Form[] = [
  { name: "BigWig", module: bigWigModule, config: { url: kept }, label: "URL", reads: bigWig },
  {
    name: "BigBed",
    module: bigBedModule,
    config: { url: kept, bedSchema: "bed6" },
    label: "URL",
    reads: bed6,
  },
  {
    name: "cCRE",
    module: ccreBigBedModule,
    config: { url: kept },
    label: "URL",
    reads: columns(numbered(10), 9),
  },
  {
    name: "gene",
    module: geneModule,
    config: { url: kept },
    label: "URL",
    reads: columns(numbered(20), 12),
  },
  {
    name: "BAM",
    module: bamModule,
    config: { url: kept, indexUrl: kept },
    label: "BAM URL",
    reads: bam,
  },
  {
    name: "BAM index",
    module: bamModule,
    config: { url: kept, indexUrl: kept },
    expected: { indexUrl: right },
    label: "BAI URL",
    reads: bai,
  },
  {
    name: "BAM reference",
    module: bamModule,
    config: { url: kept, indexUrl: kept },
    expected: { sequenceUrl: right },
    label: "Reference 2bit URL",
    reads: twoBit,
  },
  {
    name: "dynseq",
    module: dynseqModule,
    config: { url: kept, twoBitUrl: kept },
    label: "Scores BigWig URL",
    reads: bigWig,
  },
  {
    name: "dynseq reference",
    module: dynseqModule,
    config: { url: kept, twoBitUrl: kept },
    expected: { twoBitUrl: right },
    label: "Reference 2bit URL",
    reads: twoBit,
  },
  {
    name: "methylC channel",
    module: methylCModule,
    config: { urls: { plusStrand: strand, minusStrand: strand } },
    expected: { urls: { plusStrand: strand, minusStrand: { ...strand, chg: { url: right } } } },
    label: "Minus-strand CHG URL",
    reads: bigWig,
  },
  {
    name: "ruler reference",
    module: rulerModule,
    config: { sequenceUrl: kept },
    expected: { sequenceUrl: right },
    label: "2bit URL",
    reads: twoBit,
  },
  {
    name: "bulk BED dataset",
    module: bulkBedModule,
    config: { bedSchema: "bed6", datasets: [{ name: "One", url: kept }] },
    expected: { datasets: [{ name: "One", url: right }] },
    label: "URL",
    reads: bed6,
  },
  {
    name: "RepeatMasker standard",
    module: repeatMaskerModule,
    config: { sources: { standard: kept, joined: kept } },
    expected: { sources: { standard: right, joined: kept } },
    label: "Standard annotations URL",
    reads: layout(standardRepeatMaskerSchema, 6),
  },
  {
    name: "RepeatMasker joined",
    module: repeatMaskerModule,
    config: { sources: { standard: kept, joined: kept } },
    expected: { sources: { standard: kept, joined: right } },
    label: "Joined repeats URL",
    reads: layout(bigRmskSchema, 9),
  },
  {
    name: "ClinGen",
    module: clinGenModule,
    config: { url: kept, dataset: "clinGenCspec" },
    label: "URL",
    reads: layout(clinGen.cspecSchema, 9),
  },
  {
    name: "ClinVar variants",
    module: clinVarModule,
    config: { url: kept, dataset: "clinvarCnv" },
    label: "BigBed URL",
    reads: layout(clinVar.variantSchema, 12),
  },
  {
    name: "ClinVar interpretations",
    module: clinVarModule,
    config: { url: kept, dataset: "clinvarSubLolly" },
    label: "BigBed URL",
    reads: layout(clinVar.interpretationSchema, 9),
  },
  {
    name: "ClinVar submissions",
    module: clinVarModule,
    config: { url: kept, dataset: "clinvarSubLolly" },
    expected: { submissionUrl: right },
    label: "Submission details URL",
    reads: layout(clinVar.submissionSchema, 9),
  },
  {
    name: "dbSNP",
    module: dbSnpModule,
    config: { url: kept, dataset: "dbSnp155" },
    label: "URL",
    reads: columns(dbSnpFieldNames, 4),
  },
  {
    name: "DGV gold standard",
    module: dgvModule,
    config: { url: kept, dataset: "dgvGold" },
    label: "URL",
    reads: layout(dgv.dgvGoldSchema, 12),
  },
  {
    name: "DGV",
    module: dgvModule,
    config: { url: kept, dataset: "dgvMerged" },
    label: "URL",
    reads: layout(dgv.dgvStandardSchema, 9),
  },
  {
    name: "GWAS",
    module: gwasModule,
    config: { url: kept },
    label: "URL",
    reads: layout(gwasBedSchema, 4),
  },
  {
    name: "HGNC",
    module: hgncModule,
    config: { url: kept },
    label: "URL",
    reads: layout(hgncFeatureSchema, 9),
  },
  {
    name: "UCSC gaps",
    module: ucscAnnotationModule,
    config: { url: kept, dataset: "gap" },
    label: "URL",
    reads: layout(ucsc.gapSchema, 3),
  },
  {
    name: "phastCons Conserved Elements",
    module: ucscAnnotationModule,
    config: { url: kept, dataset: "phastConsElements100way" },
    label: "URL",
    reads: layout(ucsc.conservedElementSchema, 5),
  },
];

let container: HTMLDivElement | undefined;
let root: Root | undefined;

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  container = undefined;
  root = undefined;
  vi.unstubAllGlobals();
});

/** Renders a module's settings form on its own, as an application's track editor does. */
function renderForm({ module, config }: Pick<Form, "module" | "config">, showSources?: boolean) {
  const updateTrack = vi.fn<(update: object) => TrackMutationResult>(() => ({ ok: true }));
  const track = module.create({ base: { id: "track", title: "Track" }, config } as never);
  const SettingsForm = module.settingsComponent as ComponentType<FormProps>;
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() =>
    root?.render(
      <SettingsForm
        track={track}
        displayOptions={["full"]}
        updateTrack={updateTrack}
        showSources={showSources}
      />,
    ),
  );
  return updateTrack;
}

function field(label: string) {
  return [...container!.querySelectorAll("input")].find((input) =>
    [...(input.labels ?? [])].some((each) => each.textContent.replace("*", "").trim() === label),
  );
}

async function enter(label: string, url: string) {
  const input = field(label)!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, url);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(async () => {
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
  });
}

it.each(forms)(
  "takes only a $name file its track can read",
  async ({ label, reads, expected = { url: right }, ...form }) => {
    // A BigBed file that opens, but isn't what the field takes.
    const other = reads === bed6 ? columns(numbered(5), 5) : bed6;
    const files: Record<string, Uint8Array> = {
      "https://example.test/other": other,
      [right]: reads,
      // What the track's other files are, as for a BAM index, which only fits its own BAM.
      [kept]: bam,
    };
    serveRanges((url) => files[url], { allowWholeFiles: true });
    const updateTrack = renderForm(form);
    // Standalone editors still offer a title and omit browser-only actions.
    expect(field("Title")).toBeDefined();
    expect(container!.textContent).not.toContain("Apply to all");
    expect(container!.textContent).not.toContain("Sequence letters");

    await enter(label, "https://example.test/other");
    await vi.waitFor(() => expect(field(label)!.getAttribute("aria-invalid")).toBe("true"));
    expect(updateTrack).not.toHaveBeenCalled();

    await enter(label, right);
    await vi.waitFor(() => expect(updateTrack).toHaveBeenCalledOnce());
    expect(updateTrack).toHaveBeenCalledWith({ config: expected });
  },
);

it.each(forms)("hides the $name files where the host edits them itself", ({ label, ...form }) => {
  renderForm(form, false);
  expect(field(label)).toBeUndefined();
  expect(field("Title")).toBeDefined();
});

it.each([
  { files: "shown", showSources: true, heading: "BAM source" },
  { files: "hidden", showSources: false, heading: "Zoom limit" },
])("heads the BAM window limit $heading with its files $files", ({ showSources, heading }) => {
  renderForm({ module: bamModule, config: { url: kept, indexUrl: kept } }, showSources);
  const section = field("Maximum window (bp)")?.closest("fieldset");
  expect(section?.querySelector("legend")?.textContent).toBe(heading);
});

it.each<{ index: string; files: Record<string, Uint8Array>; taken: boolean }>([
  { index: "beside it", files: { "https://example.test/b.bam.bai?key=1": bai }, taken: true },
  { index: "stored elsewhere", files: {}, taken: false },
])("changes a BAM file whose index is $index", async ({ files, taken }) => {
  const url = "https://example.test/b.bam?key=1";
  serveRanges((requested) => (requested === url ? bam : files[requested]), {
    allowWholeFiles: true,
  });
  const updateTrack = renderForm({ module: bamModule, config: { url: kept, indexUrl: kept } });
  await enter("BAM URL", url);
  await vi.waitFor(() => expect(updateTrack).toHaveBeenCalledOnce());
  // Without an index beside it, the track keeps its own.
  const indexUrl = "https://example.test/b.bam.bai?key=1";
  expect(updateTrack).toHaveBeenCalledWith({ config: taken ? { url, indexUrl } : { url } });
});

it("changes a BigBed track's columns only to ones its file has", async () => {
  serveRanges(() => bed6);
  const updateTrack = renderForm({
    module: bigBedModule,
    config: { url: kept, bedSchema: "bed4" },
  });
  const choose = async (columns: string) => {
    const select = [...container!.querySelectorAll('[role="combobox"]')].find((each) =>
      each
        .getAttribute("aria-labelledby")
        ?.split(" ")
        .some((id) => document.getElementById(id)?.textContent.includes("BED columns")),
    )!;
    act(() => {
      select.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0 }));
    });
    await act(async () => {
      [...document.querySelectorAll<HTMLElement>('[role="option"]')]
        .find((option) => option.textContent === columns)!
        .click();
    });
    return select;
  };

  const select = await choose("bed9");
  await vi.waitFor(() => expect(container!.textContent).toContain("bed9 needs 9"));
  expect(updateTrack).not.toHaveBeenCalled();
  expect(select.textContent).toBe("bed4");

  await choose("bed6");
  await vi.waitFor(() =>
    expect(updateTrack).toHaveBeenCalledExactlyOnceWith({ config: { bedSchema: "bed6" } }),
  );
});
