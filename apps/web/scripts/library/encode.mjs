// Generates the Library's ENCODE tissue collections from SCREEN's biosample catalog: one per
// tissue, with each biosample's signals (DNase-seq, ATAC-seq, H3K4me3, H3K27ac and CTCF ChIP-seq,
// RNA-seq), its cCREs, and its ChromHMM states.
//
//   pnpm web library:encode                the catalog on the lab's download server
//   pnpm web library:encode --from <file>  a saved copy of it
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { checkCollection, collectionText, writeSource } from "./write.mjs";

const catalogUrl = "https://downloads.wenglab.org/human_biosamples_tracks_metadata.json";

/**
 * A signal file's URL. ENCODE's own download links answer other sites with 405, so until ENCODE
 * allows the app's origin, signals come from the lab's mirror of the same files, as SCREEN's do.
 * Once it does, return ENCODE's download link for the accession here, add its host to
 * `lint/url-hosts.mjs`, and rerun.
 */
const signalUrl = (accession) => `https://downloads.wenglab.org/Registry-V4/${accession}.bigWig`;

// Each ChIP-seq, accessibility, and expression signal a biosample can have, in track order,
// with the catalog's field prefix and the colors SCREEN and the Library's aggregate signals use.
const signals = [
  { field: "dnase", assay: "DNase-seq", color: "#06da93" },
  { field: "atac", assay: "ATAC-seq", color: "#02c7b9" },
  { field: "h3k4me3", assay: "ChIP-seq", target: "H3K4me3", color: "#ff0000" },
  { field: "h3k27ac", assay: "ChIP-seq", target: "H3K27ac", color: "#ffcd00" },
  { field: "ctcf", assay: "ChIP-seq", target: "CTCF", color: "#00b0d0" },
];
const rnaColor = "#00aa00";

const { values } = parseArgs({ options: { from: { type: "string" } } });
const catalog = values.from
  ? JSON.parse(readFileSync(values.from, "utf8"))
  : await (async () => {
      const response = await fetch(catalogUrl);
      if (!response.ok) {
        throw new Error(`${catalogUrl} answered ${response.status}`);
      }
      return response.json();
    })();
const biosamples = catalog.data.ccREBiosampleQuery.biosamples;

/** Capitalizes text whose first word is lowercase, leaving names such as iPS or HepG2 alone. */
const capitalize = (text) =>
  /^[a-z]+\b/.test(text) ? text[0].toUpperCase() + text.slice(1) : text;
const isAccession = (accession) => /^ENCFF\w+$/.test(accession ?? "");
const skipped = [];

/** A biosample's tracks, each with the parts of its title to make unique later. */
function biosampleTracks(biosample) {
  const name = capitalize(biosample.displayname);
  const shared = {
    Biosample: name,
    Tissue: capitalize(biosample.ontology),
    "Sample type": capitalize(biosample.sampleType),
    "Life stage": capitalize(biosample.lifeStage),
  };
  const tracks = [];
  const add = (type, id, label, base, config, metadata) =>
    tracks.push({
      accession: id.replace(/-ccres$/, ""),
      entry: {
        type,
        // The assay first, so lists too narrow for the whole title still tell tracks apart.
        base: { id, title: `${label}: ${name}`, ...base },
        config,
        metadata: { ...shared, ...metadata, Source: "ENCODE" },
      },
    });

  if (biosample.bigbedurl) {
    const accession = biosample.bigbedurl.match(/([^/]+)\.bigBed$/)[1];
    // Named by the accession of the signal it was called from, so it takes a suffix.
    add(
      "ccre-bigbed",
      `${accession}-ccres`,
      "cCREs",
      { display: "dense", height: 20, color: "#000000" },
      { url: biosample.bigbedurl },
      { Assay: "cCREs" },
    );
  }
  for (const { field, assay, target, color } of signals) {
    const accession = biosample[`${field}_file_accession`];
    if (!accession) {
      continue;
    }
    if (!isAccession(accession)) {
      skipped.push(`${biosample.name}: ${field} file ${accession}`);
      continue;
    }
    add(
      "bigwig",
      accession,
      target ? `${target} ${assay}` : assay,
      { display: "full", height: 50, color },
      { url: signalUrl(accession) },
      {
        Assay: assay,
        ...(target && { Target: target }),
        Experiment: biosample[`${field}_experiment_accession`],
      },
    );
  }
  for (const rna of biosample.rna_seq_tracks ?? []) {
    const accession = rna.rnaseq_file_accession;
    if (!isAccession(accession)) {
      skipped.push(`${biosample.name}: RNA-seq file ${accession}`);
      continue;
    }
    const strand = rna.id.endsWith("-minus") ? "minus" : "plus";
    add(
      "bigwig",
      accession,
      `RNA-seq, ${strand} strand`,
      { display: "full", height: 50, color: rnaColor },
      { url: signalUrl(accession) },
      { Assay: "RNA-seq", Strand: capitalize(strand), Experiment: rna.rnaseq_experiment_accession },
    );
  }
  if (biosample.chromhmm_url) {
    const stem = biosample.chromhmm_url.match(/([^/]+)\.bigBed$/)[1];
    add(
      "bigbed",
      stem,
      "ChromHMM states",
      { display: "dense", height: 20, color: "#00ff00" },
      { url: biosample.chromhmm_url },
      { Assay: "ChromHMM" },
    );
  }
  return tracks;
}

/** What a tissue's collection holds, for its description. */
function contents(tracks) {
  const has = (assay) => tracks.some(({ entry }) => entry.metadata.Assay === assay);
  const kinds = [
    ...(tracks.some(({ entry }) => entry.type === "bigwig") ? ["Signals"] : []),
    ...(has("cCREs") ? ["cCREs"] : []),
    ...(has("ChromHMM") ? ["ChromHMM states"] : []),
  ];
  if (kinds.length < 3) {
    return kinds.join(" and ");
  }
  return `${kinds.slice(0, -1).join(", ")}, and ${kinds.at(-1)}`;
}

const tissues = Map.groupBy(biosamples, ({ ontology }) => ontology);
const collections = [...tissues.keys()]
  .toSorted((a, b) => a.localeCompare(b))
  .map((tissue) => {
    const members = tissues
      .get(tissue)
      .toSorted(
        (a, b) => a.displayname.localeCompare(b.displayname) || a.name.localeCompare(b.name),
      );
    const tracks = members.flatMap(biosampleTracks);
    // Biosamples can share a description, and a biosample can have several RNA-seq experiments, so
    // a title used twice names its file too.
    const titles = Map.groupBy(tracks, ({ entry }) => entry.base.title);
    for (const [title, same] of titles) {
      if (same.length > 1) {
        for (const track of same) {
          track.entry.base.title = `${title} (${track.accession})`;
        }
      }
    }
    const id = `encode-${tissue.replaceAll(" ", "-")}`;
    const collection = {
      version: 1,
      assembly: "hg38",
      id,
      label: capitalize(tissue),
      description: `${contents(tracks)} from ${members.length} ENCODE ${tissue} ${members.length === 1 ? "biosample" : "biosamples"}.`,
      grouping: ["Biosample"],
      tracks: tracks.map(({ entry }) => entry),
    };
    checkCollection(collection, id);
    return {
      file: `${tissue.replaceAll(" ", "-")}.json`,
      text: collectionText(collection),
      collection,
    };
  });

for (const line of skipped) {
  console.warn(`Skipped ${line}: not a file accession`);
}
writeSource("encode", "from SCREEN's biosample catalog", collections);
