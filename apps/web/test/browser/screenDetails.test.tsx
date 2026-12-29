// @vitest-environment jsdom

import { act, type ComponentType } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";
import { createStores } from "../../features/browser/assemblies";

// The details load the plotting library when shown; loading it here keeps that out of each test.
await import("@weng-lab/visualization");

const roots: Root[] = [];

afterEach(() => {
  act(() => roots.splice(0).forEach((root) => root.unmount()));
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

/** A feature's details as a session's browser shows them for a track of `type`. */
function detailsElement(assemblyId: string, type: string, item: unknown) {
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
  return <Details item={item} context={context} />;
}

const details = (assemblyId: string, type: string, item: unknown) =>
  renderToStaticMarkup(detailsElement(assemblyId, type, item));

/** Shows a feature's details on the page, as the right panel does. */
async function showDetails(assemblyId: string, type: string, item: unknown) {
  (
    globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
  // The plots size themselves to their container, which jsdom can't measure.
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  roots.push(root);
  await act(async () => root.render(detailsElement(assemblyId, type, item)));
  return container;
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

/** Whether a request to the relay is a gene's expression lookup, not the one behind its SCREEN button. */
const isExpressionLookup = (init: RequestInit | undefined) =>
  /^\s*query GeneExpression\(/.test(JSON.parse(init!.body as string).query);

/** The SCREEN button across from the name heading a feature's details. */
const screenButton = (markup: string) => {
  const page = new DOMParser().parseFromString(markup, "text/html");
  const link = page.querySelector<HTMLAnchorElement>("h2 + a");
  return (
    link && {
      heading: page.querySelector("h2")?.textContent,
      name: link.getAttribute("aria-label"),
      logo: link.querySelector("img")?.getAttribute("src"),
      href: link.href,
      target: link.target,
    }
  );
};

it("puts a button with SCREEN's logo across from a cCRE's name, opening its SCREEN page", () => {
  const ccreDetails = details("hg38", "ccre-bigbed", ccre);
  expect(ccreDetails).toContain("Distal Enhancer");
  expect(screenButton(ccreDetails)).toEqual({
    heading: "EH38E3018683",
    name: "Open in SCREEN (opens in a new tab)",
    logo: "/screen-logo.svg",
    href: "https://screen.wenglab.org/GRCh38/ccre/EH38E3018683",
    target: "_blank",
  });

  // A gene's button waits on looking the gene up in SCREEN; see screenGenePage.test.tsx.
  const geneDetails = details("hg38", "gene", sp1);
  expect(geneDetails).toContain("Transcripts");
  expect(screenButton(geneDetails)).toBeNull();
});

it("has no SCREEN button for a cCRE whose name isn't a SCREEN accession, as in a custom cCRE track", () => {
  const custom = details("hg38", "ccre-bigbed", { ...ccre, name: "peak_42" });
  expect(custom).toContain("peak_42");
  expect(screenButton(custom)).toBeFalsy();
});

/** What SCREEN's gateway lists for a cCRE in each biosample: an experiment's z-score per row. */
const zScore = (
  biosample: string,
  assay: string,
  score: number,
  boundByTf = "na",
  file = "ENCFF",
) => ["ENCSR", file, assay, biosample, null, null, null, null, score, boundByTf];

/** All four Core Collection assays in one biosample. */
const core = (biosample: string, [dnase, h3k4me3, h3k27ac, ctcf]: number[], boundByTf = "no") => [
  zScore(biosample, "DNase", dnase, boundByTf),
  zScore(biosample, "H3K4me3", h3k4me3, boundByTf),
  zScore(biosample, "H3K27ac", h3k27ac, boundByTf),
  zScore(biosample, "CTCF", ctcf, boundByTf),
];

/** What SCREEN's gateway says of a cCRE across all biosamples. */
const agnostic = {
  ccre_group: "pELS",
  dnase_max_zscore: 4.123,
  atac_max_zscore: null,
  h3k4me3_max_zscore: -0.4,
  h3k27ac_max_zscore: 3.05,
  ctcf_max_zscore: 0.2,
};

it("shows how SCREEN classifies a cCRE across all biosamples, and the Core Collection's", async () => {
  const zscores = [
    // 1.5 kb from a TSS, high DNase and H3K27ac make a proximal enhancer; ATAC plays no part.
    ...core("liver", [3, 0, 2, 0]),
    zScore("liver", "ATAC", 5),
    ...core("lung", [3, 0, 2, 0]),
    // High H3K4me3 away from a TSS, without H3K27ac.
    ...core("heart", [3, 2, 0, 0]),
    ...core("kidney", [3, 0, 0, 2]),
    // Low DNase where a transcription factor binds, as the biosample's first row says for all.
    zScore("spleen", "DNase", 0.5, "yes"),
    zScore("spleen", "H3K4me3", 0, "na"),
    zScore("spleen", "H3K27ac", 0, "na"),
    zScore("spleen", "CTCF", 0, "na"),
    // Not in the Core Collection: no CTCF or H3K4me3 data,
    zScore("colon", "DNase", 3),
    zScore("colon", "H3K27ac", 2),
    // and DNase from an experiment outside the ENCODE pipeline, which doesn't count.
    zScore("brain", "DNase", -10, "na", "NA"),
    zScore("brain", "H3K4me3", 2),
    zScore("brain", "H3K27ac", 2),
    zScore("brain", "CTCF", 2),
  ];
  const fetch = vi.fn<typeof globalThis.fetch>(async () =>
    Response.json({
      data: {
        getcCREZScoresQuery: [{ ...agnostic, midccre_nearestgenes: [{ distance: 1500 }], zscores }],
      },
    }),
  );
  vi.stubGlobal("fetch", fetch);

  const page = await showDetails("hg38", "ccre-bigbed", ccre);
  await vi.waitFor(() => expect(page.querySelector("ul")).not.toBeNull());

  // Its class across all biosamples comes first, a row per value, as SCREEN's table on its side.
  const [agnosticSection, section] = [...page.querySelectorAll("section h3")].map((heading) =>
    heading.closest("section")!,
  );
  expect(agnosticSection.querySelector("h3")!.textContent).toBe(
    "Cell Type Agnostic Classification",
  );
  expect(
    [...agnosticSection.querySelectorAll("tr")].map((row) => [
      row.querySelector("th[scope=row]")!.textContent,
      row.querySelector("td")!.textContent,
    ]),
  ).toEqual([
    ["Classification", "Proximal Enhancer"],
    ["DNase max-Z", "4.12"],
    ["ATAC max-Z", "No data"],
    ["H3K4me3 max-Z", "-0.40"],
    ["H3K27ac max-Z", "3.05"],
    ["CTCF max-Z", "0.20"],
  ]);

  expect(section.querySelector("h3")!.textContent).toBe(
    "Classification Proportions, Core Collection",
  );
  expect(section.textContent).toContain("5 biosamples with DNase, H3K4me3, H3K27ac, and CTCF data");
  expect([...section.querySelectorAll("li")].map((item) => item.textContent)).toEqual([
    "Proximal Enhancer 2",
    "CA-H3K4me3 1",
    "CA-CTCF 1",
    "TF 1",
  ]);
  // The relay runs the lookup it knows by this name, for this cCRE on SCREEN's assembly.
  const [url, init] = fetch.mock.calls[0];
  expect(url).toBe("/api/screen-graphql");
  const sent = JSON.parse(init!.body as string);
  expect(sent.query).toMatch(/^\s*query CcreZScores\(/);
  expect(sent.variables).toEqual({ assembly: "GRCh38", accession: "EH38E3018683" });
});

it("asks signed-out users to sign in to see a cCRE's classes, and says when they can't load", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json({ message: "Sign in to search" }, { status: 401 })),
  );
  const signedOut = await showDetails("hg38", "ccre-bigbed", ccre);
  await vi.waitFor(() =>
    expect(signedOut.querySelector("output")?.textContent).toBe(
      "Sign in to see how SCREEN classifies this cCRE.",
    ),
  );

  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json({ errors: [{ message: "down" }] })),
  );
  const failed = await showDetails("hg38", "ccre-bigbed", ccre);
  await vi.waitFor(() =>
    expect(failed.querySelector("output")?.textContent).toBe(
      "SCREEN's classifications could not be loaded.",
    ),
  );
});

it("says when SCREEN has no classifications for a cCRE", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json({ data: { getcCREZScoresQuery: [] } })),
  );
  const unknown = await showDetails("hg38", "ccre-bigbed", ccre);
  await vi.waitFor(() =>
    expect(unknown.querySelector("output")?.textContent).toBe(
      "SCREEN has no classifications for this cCRE.",
    ),
  );
  expect(unknown.querySelector("h3")).toBeNull();
});

it("shows no SCREEN classes where the app has no key for SCREEN, or for a custom cCRE's name", async () => {
  const fetch = vi.fn<typeof globalThis.fetch>(async () =>
    Response.json({ message: "Search is not configured" }, { status: 503 }),
  );
  vi.stubGlobal("fetch", fetch);
  const unconfigured = await showDetails("hg38", "ccre-bigbed", ccre);
  await vi.waitFor(() => expect(fetch).toHaveBeenCalled());
  await act(async () => {});
  expect(unconfigured.querySelector("h3")).toBeNull();
  expect(unconfigured.querySelector("h2")!.textContent).toContain("EH38E3018683");

  fetch.mockClear();
  const custom = await showDetails("hg38", "ccre-bigbed", { ...ccre, name: "peak_42" });
  expect(custom.querySelector("h3")).toBeNull();
  expect(fetch).not.toHaveBeenCalled();
});

/** One RNA-seq experiment as SCREEN's gateway lists it, with each replicate's TPM for the gene. */
const experiment = (
  accession: string,
  tissue: string,
  replicates: (number | undefined)[],
  assay = "total RNA-seq",
) => ({
  accession,
  biosample: `${tissue} sample`,
  tissue,
  assay_term_name: assay,
  gene_quantification_files: replicates.map((tpm) => ({
    quantifications: tpm === undefined ? [] : [{ tpm }],
  })),
});

it("shows a gene's expression in each tissue, highest first, as SCREEN first plots it", async () => {
  const fetch = vi.fn<typeof globalThis.fetch>(async () =>
    Response.json({
      data: {
        gene_dataset: [
          // Each experiment is the mean of its replicates.
          experiment("ENCSR000001", "blood", [4, 6]),
          experiment("ENCSR000002", "blood", [1]),
          // A replicate without a TPM for the gene is left out.
          experiment("ENCSR000003", "liver", [20, undefined]),
          // Only total RNA-seq on GRCh38.
          experiment("ENCSR000004", "liver", [100], "polyA plus RNA-seq"),
          // An experiment without a TPM for the gene is left out.
          experiment("ENCSR000005", "lung", [undefined]),
          experiment("ENCSR000006", "brain", [2]),
          // GraphQL may leave fields null: a tissue SCREEN doesn't name shows as NA,
          { ...experiment("ENCSR000007", "lung", [1]), tissue: null },
          // and an experiment without quantification files is left out.
          { ...experiment("ENCSR000008", "lung", [3]), gene_quantification_files: null },
        ],
      },
    }),
  );
  vi.stubGlobal("fetch", fetch);

  const page = await showDetails("hg38", "gene", sp1);
  await vi.waitFor(() => expect(page.querySelector("section ul")).not.toBeNull());

  const section = page.querySelector("section h3")!.closest("section")!;
  expect(section.querySelector("h3")!.textContent).toBe("Gene Expression by Tissue");
  expect(section.textContent).toContain(
    "Total RNA-seq TPM in 5 experiments, each the mean of its replicates",
  );
  // What screen readers get in place of the plot.
  expect([...section.querySelectorAll("li")].map((item) => item.textContent)).toEqual([
    "liver: 1 experiment, median 20.0 TPM, highest 20.0 TPM",
    "blood: 2 experiments, median 3.0 TPM, highest 5.0 TPM",
    "brain: 1 experiment, median 2.0 TPM, highest 2.0 TPM",
    "NA: 1 experiment, median 1.0 TPM, highest 1.0 TPM",
  ]);
  // The relay runs the lookup it knows by this name, for the gene's unversioned Ensembl ID.
  const [url, init] = fetch.mock.calls.find(([, init]) => isExpressionLookup(init))!;
  expect(url).toBe("/api/screen-graphql");
  expect(JSON.parse(init!.body as string).variables).toEqual({
    assembly: "GRCh38",
    gene_id: "ENSG00000185591",
  });
});

it("shows no expression for a gene without an Ensembl ID, or where the app has no SCREEN key", async () => {
  const fetch = vi.fn<typeof globalThis.fetch>(async () =>
    Response.json({ message: "Search is not configured" }, { status: 503 }),
  );
  vi.stubGlobal("fetch", fetch);
  const unconfigured = await showDetails("hg38", "gene", sp1);
  await vi.waitFor(() => expect(fetch).toHaveBeenCalled());
  await act(async () => {});
  expect(unconfigured.querySelector("h3")).toBeNull();
  expect(unconfigured.querySelector("h2")!.textContent).toContain("SP1");

  fetch.mockClear();
  const refSeq = { ...sp1, feature: { ...sp1.feature, geneId: "NM_138473.3" } };

  const page = await showDetails("hg38", "gene", refSeq);
  expect(page.querySelector("h3")).toBeNull();
  expect(fetch.mock.calls.filter(([, init]) => isExpressionLookup(init))).toEqual([]);
});

it("shows a placeholder in the plot's shape, not an empty plot, while expression loads", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(() => new Promise<Response>(() => {})),
  );

  const page = await showDetails("hg38", "gene", sp1);
  const section = page.querySelector("section h3")!.closest("section")!;
  expect(section.querySelector('output[aria-label="Loading gene expression"]')).not.toBeNull();
  expect(section.querySelector("svg")).toBeNull();
});

it("keeps the rest of a cCRE's details when its SCREEN section fails to render", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  // A reply in a shape the section doesn't expect throws while it renders.
  vi.stubGlobal(
    "fetch",
    vi.fn(async () =>
      Response.json({ data: { getcCREZScoresQuery: [{ ...agnostic, zscores: null }] } }),
    ),
  );
  const page = await showDetails("hg38", "ccre-bigbed", ccre);
  await vi.waitFor(() =>
    expect(page.querySelector("output")?.textContent).toBe(
      "SCREEN's classifications could not be loaded.",
    ),
  );
  expect(page.querySelector("h2")!.textContent).toContain("EH38E3018683");
  expect(page.textContent).toContain("Distal Enhancer");
  expect(screenButton(page.innerHTML)?.href).toBe(
    "https://screen.wenglab.org/GRCh38/ccre/EH38E3018683",
  );
});

it("keeps the rest of a gene's details when its expression section fails to render", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  // A reply in a shape the section doesn't expect throws while it renders.
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof globalThis.fetch>(async (_url, init) =>
      // The lookup behind the gene's SCREEN button finds it.
      isExpressionLookup(init)
        ? Response.json({ data: { gene_dataset: null } })
        : Response.json({ data: { gene: [{ id: "ENSG00000185591.10", name: "SP1" }] } }),
    ),
  );
  const page = await showDetails("hg38", "gene", sp1);
  await vi.waitFor(() =>
    expect(page.querySelector("output")?.textContent).toBe(
      "SCREEN's expression data could not be loaded.",
    ),
  );
  expect(page.querySelector("h2")!.textContent).toContain("SP1");
  expect(page.textContent).toContain("Transcripts");
  await vi.waitFor(() =>
    expect(screenButton(page.innerHTML)?.href).toBe("https://screen.wenglab.org/GRCh38/gene/SP1"),
  );
});
