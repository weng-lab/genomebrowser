// @vitest-environment jsdom
import { afterEach, expect, it } from "vitest";
import { readSavedTabs, saveTabs } from "../../shared/workspace/panels/savedPanels";

const TABS_KEY = "workspace:right-panel-tabs";

afterEach(() => localStorage.clear());

it("forgets only an unreadable scope, keeping the others when the next save writes", () => {
  const kept = { open: ["assist"], active: "assist", visible: true, memory: {}, savedAt: 1 };
  localStorage.setItem(
    TABS_KEY,
    JSON.stringify({ kept, broken: { open: "assist", visible: "yes", savedAt: 2 } }),
  );

  expect(readSavedTabs("kept")).toEqual(kept);
  expect(readSavedTabs("broken")).toBeUndefined();

  saveTabs("other", { open: ["download"], visible: false });
  const saved = JSON.parse(localStorage.getItem(TABS_KEY)!);
  expect(Object.keys(saved).sort()).toEqual(["kept", "other"]);
  expect(saved.kept).toEqual(kept);
});
