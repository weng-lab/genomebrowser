import { execFile } from "node:child_process";
import { cp, mkdtemp, mkdir, readFile, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { expect, onTestFinished, test } from "vitest";
import { createProject } from "../src/create.js";

const execute = promisify(execFile);

async function cli() {
  const root = await mkdtemp(path.join(os.tmpdir(), "create-genomebrowser-"));
  onTestFinished(() => rm(root, { force: true, recursive: true }));
  const source = path.join(root, "src/create.ts");
  const template = path.join(root, "template");
  await writeFile(path.join(root, "package.json"), JSON.stringify({ type: "module" }));
  await mkdir(path.dirname(source));
  await cp(path.resolve(import.meta.dirname, "../src/create.ts"), source);
  await cp(path.resolve(import.meta.dirname, "fixtures/template"), template, { recursive: true });
  const executable = path.join(root, "create-genomebrowser");
  await symlink(source, executable);
  return {
    root,
    template,
    run: (name: string, linked = false) =>
      execute(process.execPath, [linked ? executable : source, name], { cwd: root }),
  };
}

test("creates an installable project without copying build output", async () => {
  const { root, template, run } = await cli();
  await mkdir(path.join(template, "dist"));
  await writeFile(path.join(template, "dist/excluded"), "excluded");

  const { stdout, stderr } = await run("My Browser");
  expect(stdout).toContain("Created a genome browser app in My Browser");
  expect(stderr).toBe("");
  const target = path.join(root, "My Browser");
  const manifest = JSON.parse(await readFile(path.join(target, "package.json"), "utf8"));
  expect(manifest.name).toBe("my-browser");
  expect(manifest.dependencies["@weng-lab/genomebrowser"]).toBe("^2.0.0-alpha.1");
  expect(await readFile(path.join(target, ".gitignore"), "utf8")).toContain("node_modules");
  for (const file of ["_gitignore", "dist/excluded"]) {
    await expect(readFile(path.join(target, file))).rejects.toMatchObject({ code: "ENOENT" });
  }
});

test("resolves the template through a linked executable and accepts an empty directory", async () => {
  const { root, run } = await cli();
  await mkdir(path.join(root, "empty"));
  await run("empty", true);
  const manifest = JSON.parse(await readFile(path.join(root, "empty/package.json"), "utf8"));
  expect(manifest.name).toBe("empty");
});

test("exits with an error and preserves files in a non-empty directory", async () => {
  const { root, run } = await cli();
  const target = path.join(root, "existing");
  await mkdir(target);
  await writeFile(path.join(target, "keep.txt"), "keep");
  await expect(run("existing")).rejects.toMatchObject({
    code: 1,
    stderr: expect.stringContaining("Target directory is not empty"),
  });
  expect(await readFile(path.join(target, "keep.txt"), "utf8")).toBe("keep");
  await expect(readFile(path.join(target, "package.json"))).rejects.toMatchObject({
    code: "ENOENT",
  });
});

test("uses the installed tracks schema for the default collection", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "create-genomebrowser-"));
  onTestFinished(() => rm(root, { force: true, recursive: true }));
  await createProject(root);

  const dependencies = path.resolve(import.meta.dirname, "../template/node_modules");
  await symlink(dependencies, path.join(root, "node_modules"), "junction");
  const collection = path.join(root, "collections/default-tracks.json");
  const { $schema } = JSON.parse(await readFile(collection, "utf8"));
  expect(await realpath(path.resolve(path.dirname(collection), $schema))).toBe(
    createRequire(collection).resolve("@weng-lab/genomebrowser-tracks/trackCollection.schema.json"),
  );
  await expect(
    readFile(path.join(root, "schemas/trackCollection.schema.json")),
  ).rejects.toMatchObject({
    code: "ENOENT",
  });
});
