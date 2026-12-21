// @vitest-environment jsdom

import type { ComponentType } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { createStores } from "../features/browser/assemblies";

/** A feature's details as a session's browser shows them for a track of `type`. */
function details(assemblyId: string, type: string, item: unknown) {
  const { useTrackStore } = createStores(assemblyId)!;
  const Details = useTrackStore.getState().registry.get(type).detailsComponent as ComponentType<{
    item: unknown;
    context: unknown;
  }>;
  const context = {
    type,
    base: { id: "track", title: "Track", display: "dense", height: 12, color: "#4b9560" },
    config: {},
    metadata: {},
  };
  return renderToStaticMarkup(<Details item={item} context={context} />);
}

const ccre = {
  chromosome: "chr12",
  start: 53_377_039,
  end: 53_377_236,
  fields: [],
  name: "EH38E3018683",
  score: 0,
  strand: ".",
  thickStart: 53_377_039,
  thickEnd: 53_377_236,
  color: "rgb(255,205,0)",
  ccreClass: "dELS",
};

const sp1 = {
  kind: "gene",
  feature: {
    kind: "gene",
    geneId: "ENSG00000185591.10",
    geneName: "SP1",
    chromosome: "chr12",
    start: 53_380_175,
    end: 53_416_446,
    strand: "+",
    transcripts: [],
  },
};

const screenLink = (markup: string) => {
  const link = new DOMParser()
    .parseFromString(markup, "text/html")
    .querySelector<HTMLAnchorElement>("a");
  return link && { text: link.textContent, href: link.href, target: link.target };
};

it("links a cCRE's and a gene's details to their SCREEN pages, beside their fields", () => {
  const ccreDetails = details("hg38", "ccre-bigbed", ccre);
  expect(ccreDetails).toContain("Distal Enhancer");
  expect(screenLink(ccreDetails)).toEqual({
    text: "View in SCREEN",
    href: "https://screen.wenglab.org/GRCh38/ccre/EH38E3018683",
    target: "_blank",
  });

  const geneDetails = details("hg38", "gene", sp1);
  expect(geneDetails).toContain("SP1");
  expect(screenLink(geneDetails)).toEqual({
    text: "View in SCREEN",
    href: "https://screen.wenglab.org/GRCh38/gene/SP1",
    target: "_blank",
  });
});
