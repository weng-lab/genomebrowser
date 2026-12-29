import { captureJourney, createSession, expect, goToRegion, test } from "./workspace.mts";

test("pan by a quarter of the window and return to a saved locus", async ({ page }) => {
  await createSession(page, "Navigation");
  await goToRegion(page, "chr1:1,001-2,200");
  const toolbar = page.getByRole("group", { name: "Genome browser controls" });
  await toolbar.getByRole("button", { name: "Pan right" }).click();
  await expect(toolbar.getByRole("button", { name: "Edit region chr1:1,301-2,500" })).toBeVisible();
  await page.getByRole("button", { name: "Add region", exact: true }).click();
  await page.getByRole("textbox", { name: "Region name" }).fill("Target");
  await page.getByRole("button", { name: "Add current region" }).click();
  await toolbar.getByRole("button", { name: "Zoom in" }).click();
  await expect(toolbar.getByRole("button", { name: "Edit region chr1:1,701-2,100" })).toBeVisible();
  await page.getByRole("button", { name: /^Target chr1:/ }).click();
  await expect(toolbar.getByRole("button", { name: "Edit region chr1:1,301-2,500" })).toBeVisible();
});

test("showing a saved track set keeps its individually hidden track hidden", async ({ page }) => {
  await createSession(page, "Track sets");
  await page.getByRole("button", { name: "Manage tracks", exact: true }).click();
  const panel = page.getByRole("tabpanel", { name: "Manage tracks" });
  await panel.getByRole("button", { name: "New track set" }).click();
  await panel.getByRole("textbox", { name: "Track set name" }).fill("Annotations");
  await panel.getByRole("checkbox", { name: "GENCODE 50 basic" }).check();
  await panel.getByRole("checkbox", { name: "Human cCREs" }).check();
  await panel.getByRole("button", { name: "Create set" }).click();
  await panel.getByRole("button", { name: "Hide Human cCREs" }).click();
  await panel.getByRole("button", { name: "Hide track set Annotations" }).click();
  await expect(page.getByText("All changes saved")).toBeVisible();
  await page.reload();

  const tracks = page.getByRole("group", { name: "Genome browser", exact: true });
  const genes = tracks.getByRole("button", { name: "Move or configure track GENCODE 50 basic" });
  const ccres = tracks.getByRole("button", { name: "Move or configure track Human cCREs" });
  await expect(panel.getByRole("button", { name: "Show track set Annotations" })).toBeVisible();
  await expect(genes).toBeHidden();
  await panel.getByRole("button", { name: "Show track set Annotations" }).click();
  await expect(genes).toBeVisible();
  await expect(ccres).toBeHidden();
  await panel.getByRole("button", { name: "Show Human cCREs" }).click();
  await expect(ccres).toBeVisible();
  await expect(page.getByText("All changes saved")).toBeVisible();
  await captureJourney(page, "track-set");
});
