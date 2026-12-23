import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import manifest from "../package.json" with { type: "json" };

// Keep the published contract independent of the build. Order is part of firstPartyTrackModules.
// The subpath name is also the track type unless the entry specifies a different one.
const tracks = [
  { name: "ruler", module: "rulerModule" },
  {
    name: "dynseq",
    module: "dynseqModule",
    helpers: ["checkDynseqFiles", "NUCLEOTIDE_COLORS", "NUCLEOTIDE_GLYPHS"],
  },
  { name: "bigbed", module: "bigBedModule", helpers: ["checkBigBedFiles", "fetchBigBedRows"] },
  { name: "bigwig", module: "bigWigModule", helpers: ["checkBigWigFiles"] },
  { name: "bulkbed", module: "bulkBedModule" },
  { name: "cave", module: "caveModule" },
  {
    name: "ccre",
    type: "ccre-bigbed",
    module: "ccreBigBedModule",
    helpers: ["ccreBigBedDetails", "checkCcreBigBedFiles"],
  },
  {
    name: "gene",
    module: "geneModule",
    helpers: ["checkGeneFiles", "geneDetails", "getGeneDatasetsForAssembly", "getGeneDatasetTitle"],
  },
  { name: "methylc", module: "methylCModule", helpers: ["checkMethylCFiles"] },
  { name: "bam", module: "bamModule", helpers: ["checkBamFiles"] },
  { name: "repeatmasker", module: "repeatMaskerModule" },
  { name: "clingen", module: "clinGenModule", helpers: ["createClinGenTrackSet"] },
  { name: "clinvar", module: "clinVarModule", helpers: ["createClinVarTrackSet"] },
  { name: "dbsnp", module: "dbSnpModule", helpers: ["createDbSnpTrackSet"] },
  { name: "gwas", module: "gwasModule", helpers: ["checkGwasFiles"] },
  { name: "dgv", module: "dgvModule" },
  { name: "ucsc-annotations", module: "ucscAnnotationModule" },
  { name: "hgnc", module: "hgncModule" },
  { name: "problematic-regions", module: "problematicRegionsModule" },
  { name: "gnomad", module: "gnomadModule", helpers: ["gnomadDatasetUrls"] },
];
const trackNames = tracks.map(({ name }) => name);

assert.equal(manifest.sideEffects, false, "package sideEffects declaration");
assert.deepEqual(
  Object.keys(manifest.exports).sort(),
  [
    ".",
    "./shared",
    "./trackCollection.schema.json",
    ...trackNames.map((name) => `./${name}`),
  ].sort(),
  "Check public subpaths in package.json and scripts/verify-package.mjs.",
);
assert.equal(
  manifest.exports["./trackCollection.schema.json"],
  "./schemas/trackCollection.schema.json",
  "collection schema export",
);
assert(manifest.files.includes("schemas"), "collection schema must ship in the package");

const { firstPartyTrackModules } = await verifyEntry(".", ["firstPartyTrackModules"], trackNames);
assert.deepEqual(
  firstPartyTrackModules.map((module) => module.type),
  tracks.map(({ name, type }) => type ?? name),
  "Check the registry order and track types in src/lib.ts against scripts/verify-package.mjs.",
);

await Promise.all(
  tracks.map(async ({ name, module, helpers = [] }, index) => {
    const entry = await verifyEntry(`./${name}`, [module, ...helpers], [name]);
    assert(
      firstPartyTrackModules[index] === entry[module],
      `firstPartyTrackModules must include the ${module} exported by ./${name}.`,
    );
  }),
);

await verifyEntry(
  "./shared",
  [
    "TrackBaseSettings",
    "TrackHeightSettings",
    "TrackRowHeightSettings",
    "TrackRowLayoutSettings",
    "TrackSettingsColorField",
    "TrackSettingsColorFieldProvider",
    "TrackSettingsFieldGrid",
    "TrackSettingsFieldRow",
    "TrackSettingsFullRow",
    "TrackSettingsLayout",
    "TrackSettingsNumberField",
    "TrackSettingsRangeFields",
    "TrackSettingsSection",
    "TrackSettingsTextField",
    "TrackSettingsUrlField",
    "TrackFileError",
    "TrackTooltip",
    "bedSchemas",
    "bedSchemaKeys",
    "bedSchemaKeySchema",
    "clientXToTrackX",
    "condenseSignalRecords",
    "createGenomicXScale",
    "formatGenomicInterval",
    "formatOptionalBedValue",
    "formatSignalValue",
    "isRowLayoutConfig",
    "packRows",
    "rowCountFromTrackHeight",
    "rowHeightFromTrackHeight",
    "trackHeightFromRowCount",
    "useRowLayout",
  ],
  [],
);

console.log(
  "Verified all built tracks subpaths, declarations, exports, and isolated entry graphs.",
);
await import("./verify-collections.mjs");

async function verifyEntry(subpath, expectedExports, expectedTracks) {
  const conditions = manifest.exports[subpath];
  assert.equal(typeof conditions.import, "string", `${subpath} import condition is missing`);
  const expectedDeclaration =
    subpath === "." ? "./dist/src/lib.d.ts" : `./dist/src/${subpath.slice(2)}/index.d.ts`;
  assert.equal(conditions.types, expectedDeclaration, `${subpath} declaration entry`);
  await access(resolve(import.meta.dirname, "..", conditions.types));

  const specifier = manifest.name + subpath.slice(1);
  const entry = await import(specifier);
  assert.deepEqual(
    Object.keys(entry).sort(),
    expectedExports.toSorted(),
    `${subpath} runtime exports`,
  );

  const sources = await collectReachableSources(fileURLToPath(import.meta.resolve(specifier)));
  const loadedTracks = trackNames.filter((name) => {
    const trackSource = new RegExp(`(?:^|/)src/${name}/index\\.[cm]?[jt]sx?$`);
    return sources.some((source) => trackSource.test(source));
  });
  assert.deepEqual(loadedTracks, expectedTracks, `${subpath} loaded track implementations`);
  return entry;
}

// Follow each entry's relative imports once. Facades can re-export a chunk without a map.
async function collectReachableSources(entryPath) {
  const visited = new Set();
  const pending = [entryPath];
  const sources = [];
  while (pending.length > 0) {
    const javascriptPath = pending.pop();
    if (visited.has(javascriptPath)) continue;
    visited.add(javascriptPath);
    const source = await readFile(javascriptPath, "utf8");
    assert(
      !source.includes("@weng-lab/genomebrowser-ui"),
      `${javascriptPath} imports @weng-lab/genomebrowser-ui`,
    );
    const pattern = /\b(?:import|export)\s+(?:[^"']*?\s+from\s*)?["'](\.[^"']+)["']/g;
    for (const [, specifier] of source.matchAll(pattern)) {
      pending.push(resolve(dirname(javascriptPath), specifier));
    }
    try {
      const sourceMap = JSON.parse(await readFile(`${javascriptPath}.map`, "utf8"));
      sources.push(...sourceMap.sources);
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
  }
  return sources;
}
