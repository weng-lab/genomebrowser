import { captureJourney, createSession, expect, test } from "./workspace.mts";

test("a hidden group survives a reload and its bookmarks still navigate", async ({ page }) => {
  await createSession(page, "Regulatory regions");
  await page.getByRole("button", { name: "Add region", exact: true }).click();
  await page.getByRole("textbox", { name: "Region name" }).fill("Promoter");
  await page.getByRole("button", { name: "Add current region" }).click();

  await page.getByRole("button", { name: "Add region", exact: true }).click();
  await page.getByRole("button", { name: "Add by coordinates or gene" }).click();
  await page.getByRole("combobox", { name: "Coordinates or gene" }).fill("SOX2");
  await page.getByRole("option", { name: /SOX2/ }).click();
  await page.getByRole("button", { name: "Apply", exact: true }).click();

  await page.getByRole("button", { name: "Add group", exact: true }).click();
  const groupName = page.getByRole("textbox", { name: "Group name" });
  await expect(groupName).toBeFocused();
  await groupName.fill("Draft");
  await expect(page.locator("label").filter({ hasText: "Group name (optional)" })).toBeVisible();
  await page.getByRole("checkbox", { name: /Promoter/ }).check();
  await page.getByRole("checkbox", { name: /SOX2/ }).check();
  await page.getByRole("button", { name: "Create group" }).click();
  await page.getByRole("button", { name: "Actions for group Draft" }).click();
  await groupName.fill("Targets");
  // Clearing the draft keeps the last nonblank name.
  await groupName.fill(" ");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Hide highlights in Targets" }).click();
  await page.getByRole("button", { name: /^Targets/, expanded: true }).click();
  await expect(page.getByText("All changes saved")).toBeVisible();

  await page.reload();
  await page.getByRole("button", { name: /^Targets/, expanded: false }).click();
  await expect(page.getByRole("button", { name: "Show highlights in Targets" })).toBeVisible();
  const group = page.getByRole("list", { name: "Targets" });
  await expect(group.getByRole("button", { name: /^Promoter .*Hidden/ })).toBeVisible();
  await captureJourney(page, "saved-regions");
  await group.getByRole("button", { name: /^SOX2 .*Hidden/ }).click();
  await expect(
    page.getByRole("button", { name: "Edit region chr3:181,711,925-181,714,436" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Show highlights in Targets" }).click();
  await expect(group.getByRole("button", { name: /Hidden/ })).toHaveCount(0);
  await expect(group.getByRole("button", { name: /^SOX2 chr3:/ })).toBeVisible();

  // Moving out and ungrouping both keep the bookmarks and return focus to their actions.
  const promoter = page.getByRole("button", { name: "Actions for region Promoter" });
  await promoter.click();
  await page.getByRole("menuitem", { name: "Remove from group" }).click();
  await expect(promoter).toBeFocused();
  await expect(group.getByRole("listitem")).toHaveCount(1);
  await page.getByRole("button", { name: "Actions for group Targets" }).click();
  await page.getByRole("menuitem", { name: "Ungroup" }).click();
  await expect(group).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Actions for region SOX2" })).toBeFocused();
  await expect(promoter).toBeVisible();
});

test("correct a reversed range and keep the bookmark until deletion is confirmed", async ({
  page,
}) => {
  await createSession(page, "Bookmarks");
  await page.getByRole("button", { name: "Add region", exact: true }).click();
  await page.getByRole("textbox", { name: "Region name" }).fill("Peak");
  await page.getByRole("button", { name: "Add by coordinates or gene" }).click();
  const coordinates = page.getByRole("combobox", { name: "Coordinates or gene" });
  await coordinates.fill("chr1:200-101");
  await coordinates.press("Enter");
  await expect(coordinates).toHaveAccessibleDescription(/Enter coordinates/);

  await coordinates.fill("chr1:101-200");
  await coordinates.press("Enter");
  const bookmark = page.getByRole("button", { name: "Peak chr1:101-200" });
  await expect(bookmark).toBeVisible();
  await expect(page.getByText("All changes saved")).toBeVisible();

  const remove = page.getByRole("button", { name: "Delete all regions" });
  await remove.click();
  const dialog = page.getByRole("dialog", { name: "Delete all regions?" });
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toBeHidden();
  await expect(bookmark).toBeVisible();
  await remove.click();
  await dialog.getByRole("button", { name: "Delete all" }).click();
  await expect(page.getByText("No regions yet")).toBeVisible();
  await expect(page.getByRole("button", { name: "Add region", exact: true })).toBeFocused();
  await expect(page.getByText("All changes saved")).toBeVisible();
  await page.reload();
  await expect(page.getByText("No regions yet")).toBeVisible();
});

test("an older unnamed highlight can be renamed, recolored and moved", async ({ page }) => {
  await createSession(page, "Older session");
  // Older sessions can have an ID and a CSS color without a name or a matching swatch.
  const region = { chromosome: "chr11", start: 5_280_600, end: 5_281_000 };
  const id = new URL(page.url()).pathname.split("/").pop();
  const saved = await page.request.patch(`/api/sessions/${id}`, {
    data: {
      clientId: crypto.randomUUID(),
      saveId: crypto.randomUUID(),
      patch: { browser: { highlights: [{ id: "HS2", region, color: "tomato", type: "filled" }] } },
    },
  });
  await expect(saved).toBeOK();
  await page.reload();
  await expect(page.getByRole("button", { name: "HS2 chr11:5,280,601-5,281,000" })).toBeVisible();
  await page.getByRole("button", { name: "Actions for region HS2" }).click();
  const colors = page.getByRole("radiogroup", { name: "Region color" });
  await expect(colors).toBeVisible();
  await expect(colors.getByRole("radio", { checked: true })).toHaveCount(0);
  await page.getByRole("textbox", { name: "Region name" }).fill("Enhancer");
  await colors.getByRole("radio", { name: "Red" }).click();
  await page.getByRole("menuitem", { name: "Edit coordinates" }).click();
  const edit = page.getByRole("form", { name: "Edit coordinates" });
  await edit.getByRole("combobox").fill("chr11:501-800");
  await edit.getByRole("button", { name: "Apply" }).click();
  await expect(page.getByText("All changes saved")).toBeVisible();

  await page.reload();
  await expect(page.getByRole("button", { name: "Enhancer chr11:501-800" })).toBeVisible();
  await page.getByRole("button", { name: "Actions for region Enhancer" }).click();
  await expect(colors.getByRole("radio", { name: "Red" })).toBeChecked();
});

test("apply a group's color to every member and keep focus on a neighboring row after deletion", async ({
  page,
}) => {
  await createSession(page, "Grouped bookmarks");
  const actions = (name: string) => page.getByRole("button", { name: `Actions for ${name}` });
  const choose = (name: string) => page.getByRole("menuitem", { name, exact: true }).click();
  for (const name of ["Region 1", "Region 2", "Region 3", "Region 4"]) {
    await page.getByRole("button", { name: "Add region", exact: true }).click();
    await expect(page.getByRole("textbox", { name: "Region name" })).toHaveAttribute(
      "placeholder",
      name,
    );
    await page.getByRole("button", { name: "Add current region" }).click();
  }
  await page.getByRole("button", { name: "Add group", exact: true }).click();
  await page.getByRole("textbox", { name: "Group name" }).fill("Targets");
  await page.getByRole("radio", { name: "Green" }).click();
  await expect(page.getByRole("checkbox", { name: "Apply color to all regions" })).toBeDisabled();
  await page.getByRole("button", { name: "Create group" }).click();
  await expect(page.getByText("No regions in this group")).toBeVisible();

  await actions("region Region 2").click();
  await choose("Hide on tracks");
  const members = ["Region 1", "Region 2"];
  for (const name of members) {
    await actions(`region ${name}`).click();
    await choose("Move to group");
    await choose("Targets");
  }
  await actions("group Targets").click();
  await choose("Apply color to all regions");
  await expect(page.getByText("All changes saved")).toBeVisible();
  await page.reload();
  const group = page.getByRole("list", { name: "Targets" });
  await expect(group.getByRole("button", { name: /^Region 2 .*Hidden/ })).toBeVisible();
  // A hidden bookmark shows "Hidden" in the picker until it is shown again.
  await actions("region Region 2").click();
  await choose("Show on tracks");
  for (const name of members) {
    await group.getByRole("button", { name: `Actions for region ${name}` }).click();
    await expect(page.getByRole("radio", { name: "Green" })).toBeChecked();
    await page.keyboard.press("Escape");
  }

  // The middle row passes focus forward, the last row passes it back.
  for (const name of ["Region 2", "Region 4"]) {
    await actions(`region ${name}`).click();
    await choose("Delete");
    await expect(actions("region Region 3")).toBeFocused();
  }
  await actions("group Targets").click();
  await choose("Delete group and regions");
  await page.getByRole("button", { name: "Delete group and regions" }).click();
  await expect(actions("region Region 3")).toBeFocused();
  await expect(group).toHaveCount(0);
});
