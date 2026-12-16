// Imports MOHD's track collections into the Library, one per ome, as MOHD's own browser shows
// them. MOHD generates the files from its data team's manifests (see the README beside them), so
// both browsers read one definition of MOHD's tracks.
//
//   pnpm web library:mohd                    the pinned commit below
//   pnpm web library:mohd --ref <commit>     another weng-lab/MOHD commit, to try it
//   pnpm web library:mohd --from <checkout>  a local MOHD checkout, to try changes before a push
//
// To take a new MOHD release, set `pinned` to its commit and run it.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { checkCollection, writeSource } from "./write.mjs";

/** The weng-lab/MOHD commit the Library's MOHD collections come from. */
const pinned = "98551c399c3ba9df63e7ae70bb1e82399fa2da9d";
const path = "src/common/components/GenomeBrowser/tracks/collections";
const omes = ["atac", "rna", "wgbs"];

const { values } = parseArgs({ options: { ref: { type: "string" }, from: { type: "string" } } });
const ref = values.ref ?? pinned;

async function read(file) {
  if (values.from) {
    return readFileSync(join(values.from, path, file), "utf8");
  }
  const url = `https://raw.githubusercontent.com/weng-lab/MOHD/${ref}/${path}/${file}`;
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`${url} answered ${response.status}`);
  }
  return response.text();
}

const collections = await Promise.all(
  omes.map(async (ome) => {
    const file = `${ome}.json`;
    const text = await read(file);
    const collection = JSON.parse(text);
    checkCollection(collection, `mohd-${ome}`);
    // Kept as MOHD wrote it, one track per line, so the import is plainly MOHD's file.
    return { file, text: text.endsWith("\n") ? text : `${text}\n`, collection };
  }),
);
writeSource(
  "mohd",
  values.from ? `from a local MOHD checkout` : `from weng-lab/MOHD at ${ref.slice(0, 8)}`,
  collections,
);
