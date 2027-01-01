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
  const name = panel.getByRole("textbox", { name: "Track set name (optional)" });
  await expect(name).toBeFocused();
  await name.fill("Annotations");
  await expect(
    panel.locator("label").filter({ hasText: "Track set name (optional)" }),
  ).toBeVisible();
  await panel.getByRole("checkbox", { name: "GENCODE 50 basic" }).check();
  await panel.getByRole("checkbox", { name: "Human cCREs" }).check();
  await panel.getByRole("button", { name: "Cancel", exact: true }).press("Tab");
  await expect(panel.getByRole("button", { name: "Create set" })).toBeFocused();
  await name.press("Enter");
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

test("a sort shows its order in the track list until it is applied", async ({ page }) => {
  await createSession(page, "Sorting");
  await page.getByRole("button", { name: "Manage tracks", exact: true }).click();
  const panel = page.getByRole("tabpanel", { name: "Manage tracks" });
  // Each row's title, in list order.
  const order = () => panel.locator("[data-drag-track] .MuiListItemText-primary").allTextContents();
  const [ruler, genes, ccres] = ["Coordinates", "GENCODE 50 basic", "Human cCREs"];
  const sortByTitleZToA = async () => {
    await panel.getByRole("combobox", { name: "Add sort option" }).click();
    await page.getByRole("option", { name: /^Title/ }).click();
    await panel
      .getByRole("group", { name: "Title sort direction" })
      .getByRole("button", { name: "Z to A" })
      .click();
  };
  await panel.getByRole("button", { name: "Sort tracks" }).click();
  await sortByTitleZToA();

  const draft = panel.getByRole("region", { name: "Sorted order, not applied" });
  await expect(draft).toBeVisible();
  await expect.poll(order).toEqual([ruler, ccres, genes]);
  await expect(
    panel.getByRole("button", { name: /^Coordinates.*Pinned · Not sorted/ }),
  ).toBeVisible();
  // Nothing moves while the sort is shown, and the user hears why.
  await panel.getByRole("button", { name: /^GENCODE 50 basic/ }).press("Alt+Shift+ArrowUp");
  await expect(
    panel.getByRole("status").filter({ hasText: "Apply or discard the sort to move tracks." }),
  ).toHaveCount(1);
  await expect.poll(order).toEqual([ruler, ccres, genes]);

  await draft.getByRole("button", { name: "Discard" }).click();
  await expect(draft).toBeHidden();
  await expect.poll(order).toEqual([ruler, genes, ccres]);

  await sortByTitleZToA();
  await draft.getByRole("button", { name: "Apply order" }).click();
  await expect(draft).toBeHidden();
  await expect(panel.getByRole("status").filter({ hasText: "Order applied." })).toHaveCount(1);
  // Applying ends sorting: the form closes, and focus goes back to the button that opens it.
  await expect(panel.getByRole("combobox", { name: "Add sort option" })).toBeHidden();
  await expect(panel.getByRole("button", { name: "Sort tracks" })).toBeFocused();
  await expect.poll(order).toEqual([ruler, ccres, genes]);
  await expect(page.getByText("All changes saved")).toBeVisible();
  await captureJourney(page, "sort-applied");
  await page.reload();
  await expect.poll(order).toEqual([ruler, ccres, genes]);

  // Reopened, the form starts from the applied sort, which the order matches. A move the sort
  // would undo brings the draft back, and the moved row keeps focus as the list changes.
  await panel.getByRole("button", { name: "Sort tracks" }).click();
  await expect(panel.getByRole("button", { name: "Remove Title", exact: true })).toBeVisible();
  await expect(draft).toBeHidden();
  const ccresRow = panel.getByRole("button", { name: /^Human cCREs/ });
  await ccresRow.press("Alt+Shift+ArrowDown");
  await expect(draft).toBeVisible();
  await expect(ccresRow).toBeFocused();
});
