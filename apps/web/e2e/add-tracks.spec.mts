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
  await expect(dialog.getByRole("combobox", { name: "Assembly for file URLs" })).toContainText(
    "hg38",
  );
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
  const exportButton = page.getByRole("button", { name: "Download SVG" });
  await expect(exportButton).toBeEnabled();
  await exportButton.press("Enter");
  const download = await pending;
  await expect(exportButton).toBeFocused();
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

test("undo a mouse save from a human session", async ({ page }) => {
  await createSession(page, "Human study");
  const dialog = await addTracks(page);
  await dialog
    .getByRole("textbox")
    .fill("track db=MM10 bigDataUrl=https://data.example.test/peaks.bb");
  await dialog.getByRole("button", { name: "Review", exact: true }).click();
  await dialog.getByRole("button", { name: "Continue with 1 track" }).click();
  await dialog.getByRole("checkbox", { name: "Save to a collection" }).check();
  await dialog.getByRole("button", { name: "Add 1 track" }).click();
  await expect(page.getByText("mm10 · Added peaks to My custom tracks")).toBeVisible();
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(page.getByText("mm10 · Restored", { exact: true })).toBeVisible();
  await page.goto("/collections?assembly=mm10");
  await expect(page.getByRole("treeitem", { name: "My custom tracks 0" })).toBeVisible();
});

test("save tracks by assembly and add only the matching file to the session", async ({ page }) => {
  await createSession(page, "Human study");
  const dialog = await addTracks(page);
  const paste = dialog.getByRole("textbox");
  const assembly = dialog.getByRole("combobox", { name: "Assembly for file URLs" });
  await paste.fill("track db=mm10 bigDataUrl=https://data.example.test/peaks.bb");
  await expect(assembly).toHaveCount(0);
  await paste.fill("https://data.example.test/peaks.bb");
  await assembly.click();
  await page.getByRole("option", { name: "Mouse (GRCm38/mm10)" }).click();
  await expect(assembly).toContainText("mm10");
  await expect(page.getByRole("listbox")).toBeHidden();
  await dialog.getByRole("button", { name: "Review", exact: true }).click();
  await expect(dialog.getByRole("gridcell", { name: "mm10", exact: true })).toBeVisible();
  await dialog.getByRole("button", { name: "Continue with 1 track" }).click();
  await expect(dialog.getByRole("checkbox", { name: "Add to the current session" })).toBeDisabled();
  await expect(dialog.getByText(/Your session uses hg38/)).toBeVisible();
  await dialog.getByRole("button", { name: "Back to table" }).click();
  await dialog.getByRole("button", { name: "Back to text" }).click();

  await paste.fill(
    "URL\tAssembly\nhttps://data.example.test/peaks.bb\tmm10\nhttps://data.example.test/signal.bw\thg38",
  );
  await dialog.getByRole("button", { name: "Review", exact: true }).click();
  await dialog.getByRole("button", { name: "Continue with 2 tracks" }).click();
  for (const id of ["mm10", "hg38"]) {
    await dialog.getByRole("checkbox", { name: `Save ${id} tracks to a collection` }).check();
  }
  await dialog.getByRole("button", { name: "Add 2 tracks" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("button", { name: "Move or configure track signal" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Move or configure track peaks" })).toHaveCount(0);
  await page.getByRole("link", { name: "Collections", exact: true }).click();
  const custom = page.getByRole("treeitem", { name: "My custom tracks 1" });
  await custom.click();
  await expect(page.getByRole("row").filter({ hasText: "signal" })).toContainText("hg38");
  await page.getByRole("combobox", { name: "Assembly" }).click();
  await page.getByRole("option", { name: "Mouse (GRCm38/mm10)" }).click();
  const mouse = page.getByRole("row").filter({ hasText: "My custom tracks" });
  await expect(mouse).toContainText("mm10");
  await mouse.getByRole("button", { name: "My custom tracks" }).click();
  await expect(page.getByRole("row").filter({ hasText: "peaks" })).toContainText("mm10");
  await page.reload();
  await expect(page.getByRole("row").filter({ hasText: "peaks" })).toContainText("mm10");
  await expect(page.getByText(/Only hg38 tracks can be added/)).toBeVisible();
  await expect(page.getByRole("columnheader", { name: "In session" })).toHaveCount(0);
  await captureJourney(page, "mouse-collection");
});
