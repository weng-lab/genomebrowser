import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { firstPartyTrackModules } from "@weng-lab/genomebrowser-tracks";
import core from "../../core/package.json" with { type: "json" };

const cli = resolve(import.meta.dirname, "../../core", core.bin.genomebrowser);
const schemaFile = "trackCollection.schema.json";
const cwd = await mkdtemp(resolve(tmpdir(), "verify-genomebrowser-"));
try {
  // Exercise the TypeScript module list a consumer passes to the built CLI.
  const entry = import.meta.resolve("@weng-lab/genomebrowser-tracks");
  await writeFile(
    resolve(cwd, "trackModules.ts"),
    `export { firstPartyTrackModules as trackModules } from "${entry}";\n`,
  );
  const args = [cli, "schema", "--from", "./trackModules.ts#trackModules", "--out", schemaFile];
  execFileSync(process.execPath, args, { cwd });
  execFileSync(process.execPath, [...args, "--check"], { cwd });

  const schema = JSON.parse(await readFile(resolve(cwd, schemaFile), "utf8"));
  assert.equal(
    schema.properties.tracks.items.oneOf.length,
    firstPartyTrackModules.length,
    "genomebrowser schema must include all first-party modules",
  );

  const regenerate = "Run pnpm schema:tracks from the repository root.";
  const url = new URL(
    import.meta.resolve("@weng-lab/genomebrowser-tracks/trackCollection.schema.json"),
  );
  let shippedSchema;
  try {
    shippedSchema = JSON.parse(await readFile(url, "utf8"));
  } catch (error) {
    throw new Error(`Cannot read the first-party collection schema. ${regenerate}`, {
      cause: error,
    });
  }
  assert(
    isDeepStrictEqual(shippedSchema, schema),
    `The first-party collection schema is stale. ${regenerate}`,
  );
} finally {
  await rm(cwd, { recursive: true, force: true });
}

console.log("Verified the built collection CLI module-loading workflow.");
