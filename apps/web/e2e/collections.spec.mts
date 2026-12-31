import { captureJourney, createSession, expect, test } from "./workspace.mts";

test("restore a deleted collection with its tracks after a reload", async ({ page }) => {
  await createSession(page, "Collections");
  await page.getByRole("link", { name: "Collections", exact: true }).click();
  await page.getByRole("button", { name: "Add collection", exact: true }).click();
  await page.getByRole("textbox", { name: "Collection name" }).fill("Empty review");
  await page.getByRole("button", { name: "Create collection" }).click();
  await expect(page.getByRole("treeitem", { name: "Empty review 0" })).toBeVisible();
  await page.getByRole("treeitem", { name: "Default tracks 2" }).click();
  const gene = page.getByRole("row").filter({ hasText: "GENCODE 50 basic" });
  await gene.getByRole("checkbox", { name: "Select row" }).check();
  await page.getByRole("button", { name: "Copy to collection" }).click();
  await page.getByText("New collection…", { exact: true }).click();
  await page.getByRole("textbox", { name: "Collection name" }).fill("My genes");
  await page.getByRole("button", { name: "Create collection" }).click();

  const genes = page.getByRole("treeitem", { name: "My genes 1" });
  await genes.click();
  await page.getByRole("button", { name: "Actions for collection My genes" }).click();
  await page.getByRole("menuitem", { name: "Delete collection" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete collection" }).click();
  await expect(genes).toHaveCount(0);
  await page.getByRole("treeitem", { name: "Recently deleted" }).click();
  const restore = page.getByRole("button", { name: "Restore My genes" });
  await expect(restore).toBeVisible();
  await page.reload();
  await restore.click();
  await genes.click();
  await expect(page.getByRole("heading", { name: "My genes", exact: true })).toBeVisible();
  await expect(gene).toBeVisible();
  await captureJourney(page, "restored-collection");

  // The restored collection is populated again in Add tracks, beside the empty one.
  await page.getByRole("link", { name: "Browser", exact: true }).click();
  await page
    .getByRole("navigation", { name: "Workspace" })
    .getByRole("button", { name: "Add tracks" })
    .click();
  const card = (name: RegExp) => page.getByRole("button", { name, expanded: false });
  await expect(card(/^My genes/).getByTestId("LayersIcon")).toBeVisible();
  await expect(card(/^Empty review/).getByTestId("LayersOutlinedIcon")).toBeVisible();
  await expect(card(/^My custom tracks/).getByTestId("InboxOutlinedIcon")).toBeVisible();
  await expect(card(/^Default tracks/).getByTestId("StarOutlineIcon")).toBeVisible();
  await page.getByRole("tab", { name: "Library" }).click();
  await page.getByRole("button", { name: /^Gene Annotations/ }).click();
  await expect(card(/^GENCODE/).getByTestId("LayersIcon")).toBeVisible();
});

test("hovering a notification pauses only that card until the pointer leaves", async ({ page }) => {
  await page.goto("/collections");
  const notifications = page.getByRole("region", { name: "Notifications" });
  const create = async (name: string) => {
    await page.getByRole("button", { name: "Add collection", exact: true }).click();
    await page.getByRole("textbox", { name: "Collection name" }).fill(name);
    await page.getByRole("button", { name: "Create collection" }).click();
    const notice = notifications
      .getByRole("status")
      .filter({ hasText: `Created collection ${name}` });
    await expect(notice).toBeVisible();
    return notice;
  };
  const first = await create("Promoters");
  const second = await create("Enhancers");
  await second.hover();
  await expect(first).toBeVisible();
  await expect(first).toHaveCount(0);
  await expect(second).toBeVisible();
  await page.getByRole("button", { name: "Add collection", exact: true }).hover();
  await expect(second).toHaveCount(0);
});
