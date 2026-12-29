import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { Page } from "@playwright/test";
import { captureJourney, createSession, expect, goToRegion, test } from "./workspace.mts";

async function addTracks(page: Page) {
  await page.getByRole("button", { name: "Add tracks", exact: true }).click();
  await page.getByRole("button", { name: "Add custom tracks" }).click();
  return page.getByRole("dialog", { name: "Add custom tracks" });
}

test("edit a file before adding it, reopen and export its measured signal and peaks", async ({
  page,
}) => {
  await createSession(page, "Sample tracks");
  const dialog = await addTracks(page);
  await dialog
    .getByRole("textbox")
    .fill("https://data.example.test/signal.bw\nhttps://data.example.test/peaks.bb");
  await dialog.getByRole("button", { name: "Review", exact: true }).click();
  await dialog.getByRole("gridcell", { name: "signal", exact: true }).dblclick();
  await dialog.getByRole("textbox").fill("Test signal");
  await dialog.getByRole("textbox").press("Enter");
  await expect(dialog.getByRole("gridcell", { name: "Test signal", exact: true })).toBeVisible();
  const next = dialog.getByRole("button", { name: "Continue with 2 tracks" });
  await expect(next).toBeEnabled();
  await captureJourney(page, "review-tracks");
  await next.click();
  await dialog.getByRole("button", { name: "Add 2 tracks" }).click();
  await expect(
    page.getByRole("button", { name: "Move or configure track Test signal" }),
  ).toBeVisible();

  await goToRegion(page, "chr1:1-100");
  await expect(page.getByText("All changes saved")).toBeVisible();
  await page.reload();

  await page.getByRole("button", { name: "Download", exact: true }).click();
  const pending = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download SVG" }).click();
  const download = await pending;
  expect(download.suggestedFilename()).toContain("chr1_1-100");
  const svg = await readFile(await download.path(), "utf8");
  // The reader fixtures start with a negative signal and a BED interval called alpha.
  expect(svg).toContain("Test signal");
  expect(svg).toContain(">-4.5<");
  expect(svg).toContain('aria-label="alpha"');
  await captureJourney(page, "signal-and-peaks");
});

test("retry a workbook import and edit tracks", { tag: "@collection-retry" }, async ({ page }) => {
  await createSession(page, "Workbook");
  const dialog = await addTracks(page);
  await dialog
    .getByLabel("File of URLs, track lines, or a table of tracks")
    .setInputFiles(join(import.meta.dirname, "../test/fixtures/tracks.xlsx"));
  await dialog.getByRole("button", { name: "Continue with 2 tracks" }).click();
  await dialog.getByRole("checkbox", { name: "Save to a collection" }).check();
  // The session succeeds immediately. Only the first collection write fails.
  await page.route("**/api/collections/*/tracks", (route) => route.fulfill({ status: 503 }), {
    times: 1,
  });
  const add = dialog.getByRole("button", { name: "Add 2 tracks" });
  await add.click();
  await expect(dialog.getByText(/The session has them/)).toBeVisible();
  await expect(
    dialog.getByText("The session already shows every one of these files."),
  ).toBeVisible();
  await add.click();
  await expect(dialog).toBeHidden();
  for (const name of ["Peaks", "Signal"]) {
    await expect(page.getByRole("button", { name: `Move or configure track ${name}` })).toHaveCount(
      1,
    );
  }
  await page.getByRole("link", { name: "Collections", exact: true }).click();
  await page.getByRole("treeitem", { name: "My custom tracks 2" }).click();

  await expect(
    page
      .getByRole("row")
      .filter({ hasText: "Peaks" })
      .getByRole("gridcell", { name: "0.3", exact: true }),
  ).toBeVisible();
  // Signal is the saved result of an Excel formula.
  await page.getByRole("button", { name: "Remove Signal from the session" }).click();
  await expect(page.getByRole("button", { name: "Add Signal to the session" })).toBeVisible();
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(page.getByRole("button", { name: "Remove Signal from the session" })).toBeVisible();
  await page.getByRole("gridcell", { name: "Peaks", exact: true }).dblclick();
  const editor = page.getByRole("gridcell").getByRole("textbox");
  await editor.fill("Study peaks");
  await editor.press("Enter");
  await expect(page.getByRole("gridcell", { name: "Study peaks", exact: true })).toBeVisible();
  await page.getByRole("button", { name: /another version of Study peaks/ }).click();
  await page.getByRole("menuitem", { name: "Switch to this version" }).click();
  await expect(
    page.getByRole("button", { name: "Remove Study peaks from the session" }),
  ).toBeVisible();
  await expect(page.getByText("All changes saved")).toBeVisible();
  await page.getByRole("link", { name: "Browser", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Move or configure track Study peaks" }),
  ).toBeVisible();
  await page.reload();
  const tracks = page.getByRole("group", { name: "Genome browser", exact: true });
  await expect(
    tracks.getByRole("button", { name: "Move or configure track Study peaks" }),
  ).toBeVisible();
  await expect(
    tracks.getByRole("button", { name: "Move or configure track Signal" }),
  ).toBeVisible();
  await expect(
    tracks.getByRole("button", { name: "Move or configure track Peaks", exact: true }),
  ).toHaveCount(0);
});
