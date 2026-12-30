// @vitest-environment jsdom

import {
  geneModule,
  getGeneDatasetsForAssembly,
  getGeneDatasetTitle,
  type GeneCreateInput,
} from "@weng-lab/genomebrowser-tracks/gene";
import { describe, expect, it } from "vitest";
import { button, choose, field, typeInto } from "../settings/fields";
import { mountTrack, type MountedTrack } from "../mountTrack";

let view: MountedTrack;
let container: HTMLDialogElement;

/** Mounts a gene track in a browser on `assemblyId` and opens its settings like a user. */
async function openGeneSettings(track: GeneCreateInput, assemblyId = "hg38") {
  view = await mountTrack({
    module: geneModule,
    track,
    data: [],
    region: { chromosome: "chr1", start: 0, end: 1000 },
    assembly: { id: assemblyId, chromosomes: { chr1: 248_956_422 } },
  });
  container = await view.openSettings();
  const mounted = view;
  /** The track the browser stores after the panel's updates. */
  return () => geneModule.validate(mounted.trackStore.getState().getTrack(track.base.id));
}
const settle = (update: () => unknown) => view.settle(update);
describe("Gene settings", () => {
  it("renders gene highlighting controls and forwards query changes", async () => {
    const stored = await openGeneSettings({
      base: {
        id: "genes",
        title: "Genes",
      },
      config: { url: "YOUR_URL_HERE", geneName: "TP53", highlightColor: "#123456" },
    });

    const input = field(container, "Highlight gene");
    expect(input.value).toBe("TP53");
    expect(container.textContent).not.toContain("Annotation dataset");
    typeInto(input, "BRCA1");
    expect(stored().config.geneName).toBe("BRCA1");
  });

  it("selects an assembly-compatible dataset for a host-owned track", async () => {
    const stored = await openGeneSettings({
      base: {
        id: "genes",
        title: "Genes",
      },
      source: "host",
      config: { url: "https://example.org/uncataloged.bb" },
    });

    expect(field(container, "URL").disabled).toBe(true);
    await choose(container, "Annotation dataset", "GENCODE comprehensive");
    expect(stored().config).toMatchObject({
      url: "https://users.wenglab.org/niship/gencodefiles/human.gencode.v49.comprehensive.annotation.bb",
      originalSourceUrl: "https://example.org/uncataloged.bb",
    });

    const { base, config, source } = geneModule.validate(JSON.parse(JSON.stringify(stored())));
    const saved = await openGeneSettings({
      base: { id: base.id, title: base.title },
      config,
      source,
    });
    await settle(() => button(container, "Restore original source").click());

    expect(saved().config.url).toBe("https://example.org/uncataloged.bb");
    expect(saved().config.originalSourceUrl).toBeUndefined();
    expect(field(container, "Annotation dataset").value).toBe("");
    expect(container.textContent).not.toContain("Version");
  });

  it("restores MANE after an earlier dataset selection that did not save the original URL", async () => {
    const stored = await openGeneSettings({
      base: { id: "mane", title: "MANE Select Plus Clinical" },
      config: { url: getGeneDatasetsForAssembly("hg38")[0].url },
      metadata: { Source: "UCSC" },
      source: "host",
    });

    await settle(() => button(container, "Restore original source").click());
    expect(stored().config.url).toBe("https://hgdownload.soe.ucsc.edu/gbdb/hg38/mane/mane.bb");
  });

  it("changes the version within the selected GENCODE variant", async () => {
    const stored = await openGeneSettings({
      base: {
        id: "genes",
        title: "Genes",
      },
      source: "host",
      config: {
        url: "https://users.wenglab.org/niship/gencodefiles/human.gencode.v40.basic.annotation.bb",
      },
    });

    expect(field(container, "Version").value).toBe("40");
    await choose(container, "Version", "46");
    expect(stored().config.url).toBe(
      "https://users.wenglab.org/niship/gencodefiles/human.gencode.v46.basic.annotation.bb",
    );
  });

  it.each([false, true])(
    "switches M25 variants and preserves settings (custom title: %s)",
    async (customTitle) => {
      const [basic, comprehensive] = getGeneDatasetsForAssembly("mm10");
      const input = {
        base: {
          id: "mouse-genes",
          title: customTitle ? "My mouse genes" : getGeneDatasetTitle(basic),
          display: "merged",
          color: "#123456",
          height: 72,
        },
        source: "host",
        config: {
          url: basic.url,
          geneName: "Xkr4",
          rowHeight: 18,
          tagColors: [{ tag: "basic", color: "#abcdef" }],
        },
      } satisfies GeneCreateInput;
      const track = geneModule.create(input);
      const stored = await openGeneSettings(input, "mm10");
      // In a mounted browser the renderer owns the height; the switch must keep it.
      const { height } = stored().base;
      expect(field(container, "Version").value).toBe("M25");
      await choose(container, "Annotation dataset", "GENCODE comprehensive");
      const updated = stored();
      expect(updated.config).toEqual({ ...track.config, url: comprehensive.url });
      expect(updated.base).toEqual({
        ...track.base,
        height,
        title: customTitle ? track.base.title : getGeneDatasetTitle(comprehensive),
      });
      expect(field(container, "Annotation dataset").value).toBe("GENCODE comprehensive");
    },
  );

  it("shows an empty state for an unsupported assembly", async () => {
    const stored = await openGeneSettings(
      {
        base: {
          id: "genes",
          title: "Genes",
        },
        source: "host",
        config: { url: "YOUR_URL_HERE" },
      },
      "mm39",
    );
    expect(container.textContent).toContain("No datasets available for mm39.");
    expect(field(container, "Annotation dataset").disabled).toBe(true);
    expect(stored().config.url).toBe("YOUR_URL_HERE");
  });
});
