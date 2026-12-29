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
  await page.getByRole("textbox", { name: "Group name" }).fill("Targets");
  await page.getByRole("checkbox", { name: /Promoter/ }).check();
  await page.getByRole("checkbox", { name: /SOX2/ }).check();
  await page.getByRole("button", { name: "Create group" }).click();
  await page.getByRole("button", { name: "Hide highlights in Targets" }).click();
  await expect(page.getByText("All changes saved")).toBeVisible();

  await page.reload();
  await expect(page.getByRole("button", { name: "Show highlights in Targets" })).toBeVisible();
  const group = page.getByRole("list", { name: "Targets" });
  await expect(group.getByRole("button", { name: /^Promoter .*Hidden/ })).toBeVisible();
  await captureJourney(page, "saved-regions");
  await group.getByRole("button", { name: /^SOX2 .*Hidden/ }).click();
  await expect(
    page.getByRole("button", { name: "Edit region chr3:181,711,925-181,714,436" }),
  ).toBeVisible();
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
  await expect(page.getByText("All changes saved")).toBeVisible();
  await page.reload();
  await expect(page.getByText("No regions yet")).toBeVisible();
});
