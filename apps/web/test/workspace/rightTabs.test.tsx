// @vitest-environment jsdom
import { act, useState } from "react";
import { createRoot, hydrateRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { z } from "zod";
import { setTestPathname } from "../workspaceFixture";
import { useKeepTab, useOpenTab, useShownTab } from "../../shared/workspace/panels/rightTabs";
import { useTabMemory } from "../../shared/workspace/panels/tabMemory";
import { Workspace } from "../../shared/workspace/Workspace";
import { WorkspacePage } from "../../shared/workspace/WorkspacePage";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

let root: Root | undefined;
let container: HTMLDivElement;
/** The elements asked to scroll into view, which jsdom cannot do itself. */
let scrolledIntoView: Element[] = [];
beforeEach(() => {
  scrolledIntoView = [];
  Element.prototype.scrollIntoView = function (this: Element) {
    scrolledIntoView.push(this);
  };
});
afterEach(() => {
  items = new Set(["a", "b"]);
  act(() => root?.unmount());
  root = undefined;
  container?.remove();
  localStorage.clear();
});

/** Unmounts the page, as a reload does, keeping what this browser saved. */
const reload = () => {
  act(() => root?.unmount());
  root = undefined;
  container.remove();
};

function Counter({ name }: { name: string }) {
  const [count, setCount] = useState(0);
  return <button onClick={() => setCount((value) => value + 1)}>{`${name} ${count}`}</button>;
}

/** A counter its tab keeps after closing, as a tool keeps the choices made in it. */
function RememberedCounter({ name }: { name: string }) {
  const [count, setCount] = useTabMemory(0, z.number());
  return <button onClick={() => setCount(count + 1)}>{`${name} ${count}`}</button>;
}

/** A draft its tab holds until applied, so editing it keeps the tab, as Manage tracks does with a sort. */
function Draft() {
  const keepTab = useKeepTab();
  const [edits, setEdits] = useState(0);
  return (
    <button
      onClick={() => {
        setEdits(edits + 1);
        keepTab();
      }}
    >{`Draft ${edits}`}</button>
  );
}

const TITLES: Record<string, string> = {
  assist: "Assist",
  settings: "Settings",
  download: "Download",
  sort: "Sort",
};
const REMEMBERING = new Set(["download", "sort"]);

function Opener() {
  const openTab = useOpenTab();
  const shownTab = useShownTab();
  return (
    <>
      <output>{shownTab ?? "none"}</output>
      {["settings", "download", "sort", "item/a", "item/b", "draft"].map((id) => (
        <button key={id} onClick={() => openTab(id)}>{`Open ${id}`}</button>
      ))}
      <button onClick={() => openTab("item/a", { focus: false })}>Open item/a in place</button>
    </>
  );
}

/** The items the page builds a tab for, as it would one per track. */
let items = new Set(["a", "b"]);
const buildItemTab = (id: string) => {
  if (id === "draft") return { id, title: "Draft", icon: <span />, children: <Draft /> };
  const item = id.startsWith("item/") ? id.slice("item/".length) : undefined;
  if (!item || !items.has(item)) return undefined;
  return { id, title: `Item ${item}`, icon: <span />, children: <Counter name={`Item ${item}`} /> };
};

/** The page listing the tabs with `ids`. */
function page(ids = Object.keys(TITLES), scope?: string) {
  return (
    <Workspace navigation={{ sections: [] }}>
      <WorkspacePage
        title="Browser"
        rightScope={scope}
        rightTab={buildItemTab}
        right={ids.map((id) => ({
          id,
          title: TITLES[id],
          icon: <span />,
          children: REMEMBERING.has(id) ? (
            <RememberedCounter name={TITLES[id]} />
          ) : (
            <Counter name={TITLES[id]} />
          ),
        }))}
      >
        <Opener />
      </WorkspacePage>
    </Workspace>
  );
}

/** Renders the page listing the tabs with `ids`; rendering again keeps the page mounted. */
function render(ids = Object.keys(TITLES), scope?: string) {
  if (!root) {
    setTestPathname("/browser");
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  }
  act(() => root!.render(page(ids, scope)));
}
const tabs = () =>
  [...container.querySelectorAll('#right-panel [role="tab"]')].map((tab) => tab.textContent);
const selected = () =>
  container.querySelector('#right-panel [role="tab"][aria-selected="true"]')?.textContent;
const shownContent = () =>
  container.querySelector<HTMLElement>('#right-panel [role="tabpanel"]:not([inert])')?.textContent;
const shownTab = () => container.querySelector("output")?.textContent;
const panelHidden = () => container.querySelector("#right-panel")!.hasAttribute("inert");
const click = (selector: string) =>
  act(() => container.querySelector<HTMLElement>(selector)!.click());
const clickText = (text: string) =>
  act(() =>
    [...container.querySelectorAll<HTMLButtonElement>("button")]
      .find((button) => button.textContent === text)!
      .click(),
  );
const close = (title: string) => click(`#right-panel [title="Close ${title}"]`);
const tabElement = (title: string) =>
  [...container.querySelectorAll<HTMLElement>('#right-panel [role="tab"]')].find(
    (tab) => tab.textContent === title,
  )!;
const doubleClick = (element: Element) =>
  act(() => {
    element.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
  });
/** The titles of the open tabs that are previews. */
const previews = () =>
  [...container.querySelectorAll('#right-panel [role="tab"][data-preview]')].map(
    (tab) => tab.textContent,
  );
/** Keeps the shown tab, as double-clicking it does, so the next tab opens at the end of the strip. */
const keepShown = () =>
  doubleClick(container.querySelector('#right-panel [role="tab"][aria-selected="true"]')!);
/** Opens a tab from elsewhere on the page and keeps it. */
const openKept = (id: string) => {
  clickText(`Open ${id}`);
  keepShown();
};
const mainButton = "header button[aria-pressed]";
const panelToggle = 'button[aria-keyshortcuts="Control+Alt+b"]';
const newTab = '#right-panel button[aria-label="New tab"]';
const entries = () =>
  [...container.querySelectorAll('#right-panel [role="menuitem"]')].map((item) => item.textContent);
const launch = (title: string) =>
  act(() =>
    [...container.querySelectorAll<HTMLElement>('#right-panel [role="menuitem"]')]
      .find((item) => item.textContent === title)!
      .click(),
  );
const pressDelete = (target: HTMLElement) =>
  act(() => {
    target.dispatchEvent(new KeyboardEvent("keydown", { key: "Delete", bubbles: true }));
  });
const toggleRightPanel = () =>
  act(() => {
    for (const type of ["keydown", "keyup"]) {
      document.dispatchEvent(
        new KeyboardEvent(type, {
          key: "b",
          code: "KeyB",
          ctrlKey: true,
          altKey: true,
          bubbles: true,
        }),
      );
    }
  });
/** Renders the page and opens its main tab, which most tests start from. */
const setup = () => {
  render();
  click(mainButton);
};

it("starts hidden on the launcher, with the main tab's content already mounted", () => {
  render();
  expect(panelHidden()).toBe(true);
  // The main tab works while closed, as AI Assist keeps its connection and runs.
  expect(container.querySelector("#right-panel")!.textContent).toContain("Assist 0");

  click(panelToggle);
  expect(panelHidden()).toBe(false);
  expect(tabs()).toEqual(["New tab"]);
  expect(entries()).toEqual(["Assist", "Settings", "Download", "Sort"]);
  launch("Assist");
  expect(tabs()).toEqual(["Assist"]);
});

it("tells the page which tab shows, and none while the panel is hidden", () => {
  render();
  expect(shownTab()).toBe("none");
  openKept("item/a");
  expect(shownTab()).toBe("item/a");
  clickText("Open item/b");
  expect(shownTab()).toBe("item/b");
  click('#right-panel [role="tab"]');
  expect(shownTab()).toBe("item/a");
  click(panelToggle);
  expect(shownTab()).toBe("none");
  click(panelToggle);
  expect(shownTab()).toBe("item/a");
});

it("shows requested tabs once, including when the panel was hidden", () => {
  render();
  clickText("Open settings");
  expect(panelHidden()).toBe(false);
  expect(tabs()).toEqual(["Settings"]);

  keepShown();
  click(mainButton);
  click(panelToggle);
  expect(panelHidden()).toBe(true);
  clickText("Open settings");
  clickText("Open settings");
  expect(panelHidden()).toBe(false);
  expect(tabs()).toEqual(["Settings", "Assist"]);
  expect(selected()).toBe("Settings");
  expect(shownContent()).toBe("Settings 0");
});

it("moves focus to the opened tab, unless the control asks to keep it", () => {
  render();
  const quiet = [...container.querySelectorAll<HTMLButtonElement>("button")].find(
    (button) => button.textContent === "Open item/a in place",
  )!;
  quiet.focus();
  act(() => quiet.click());
  expect(tabs()).toEqual(["Item a"]);
  expect(panelHidden()).toBe(false);
  expect(document.activeElement).toBe(quiet);
  expect(previews()).toEqual(["Item a"]);

  clickText("Open settings");
  expect(document.activeElement).toBe(tabElement("Settings"));
});

it("opens a tab as a preview, which the next tab opened while it shows replaces in place", () => {
  setup();
  // The main tab is never a preview.
  expect(previews()).toEqual([]);
  clickText("Open settings");
  expect(previews()).toEqual(["Settings"]);
  clickText("Open download");
  expect(tabs()).toEqual(["Assist", "Download"]);
  expect(previews()).toEqual(["Download"]);
  expect(shownContent()).toBe("Download 0");

  // Double-clicking keeps it, so the next tab opens at the end of the strip, as a preview.
  doubleClick(tabElement("Download"));
  expect(previews()).toEqual([]);
  clickText("Open sort");
  expect(tabs()).toEqual(["Assist", "Download", "Sort"]);
  expect(previews()).toEqual(["Sort"]);
  // A tab opened while a kept one shows opens at the end of the strip too, so previews can add up.
  click('#right-panel [role="tab"]:nth-child(2)');
  clickText("Open settings");
  expect(tabs()).toEqual(["Assist", "Download", "Sort", "Settings"]);
  expect(previews()).toEqual(["Sort", "Settings"]);
  // Opening an open preview shows it and leaves it a preview.
  clickText("Open sort");
  expect(selected()).toBe("Sort");
  expect(previews()).toEqual(["Sort", "Settings"]);
});

it("opens the tab chosen in the launcher beside the preview that showed, as a second preview", () => {
  render();
  clickText("Open settings");
  click(newTab);
  expect(tabs()).toEqual(["Settings", "New tab"]);
  launch("Download");
  expect(tabs()).toEqual(["Settings", "Download"]);
  expect(previews()).toEqual(["Settings", "Download"]);
  // The launcher is no preview itself.
  click(newTab);
  expect(previews()).toEqual(["Settings", "Download"]);
});

it("offers to keep the shown preview under the strip, and moves focus to the kept tab", () => {
  setup();
  const keepButton = () =>
    [...container.querySelectorAll<HTMLButtonElement>("#right-panel button")].find(
      (button) => button.textContent === "Keep open",
    );
  // Only a shown preview has the bar.
  expect(keepButton()).toBeUndefined();
  clickText("Open settings");
  expect(container.querySelector("#right-panel")!.textContent).toContain(
    "Preview: tabs opened from the page replace it",
  );
  click('#right-panel [role="tab"]');
  expect(keepButton()).toBeUndefined();
  click('#right-panel [role="tab"]:nth-child(2)');

  act(() => keepButton()!.click());
  expect(previews()).toEqual([]);
  expect(keepButton()).toBeUndefined();
  expect(document.activeElement?.textContent).toBe("Settings");
});

it("keeps the shown preview with Enter, and describes previews to assistive technology", () => {
  render();
  clickText("Open settings");
  const settings = tabElement("Settings");
  expect(settings.getAttribute("aria-keyshortcuts")).toContain("Enter");
  const hint = document.getElementById(settings.getAttribute("aria-describedby")!);
  expect(hint?.textContent).toContain(
    "To keep it, double-click it, or press Enter while it shows.",
  );
  // Only the tabs it describes read it, not someone reading through the panel.
  expect(hint?.hidden).toBe(true);

  act(() => {
    settings.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
  });
  expect(previews()).toEqual([]);
  expect(settings.hasAttribute("aria-describedby")).toBe(false);
  expect(settings.getAttribute("aria-keyshortcuts")).not.toContain("Enter");
});

it("describes a preview that does not show as replaced only while it shows", () => {
  setup();
  clickText("Open settings");
  click('#right-panel [role="tab"]');
  const settings = tabElement("Settings");
  const hint = document.getElementById(settings.getAttribute("aria-describedby")!);
  expect(hint?.textContent).toContain("if it is selected when you open another tab");
  expect(hint?.hidden).toBe(true);
});

it("replaces the preview the strip shows when the chosen tab is one the page cannot show", () => {
  localStorage.setItem(
    "workspace:right-panel-tabs",
    JSON.stringify({
      alpha: {
        open: ["item/c", "sort"],
        active: "item/c",
        previews: ["sort"],
        visible: true,
        memory: {},
        savedAt: 1,
      },
    }),
  );
  render(undefined, "alpha");
  expect(tabs()).toEqual(["Sort"]);
  expect(previews()).toEqual(["Sort"]);
  clickText("Open download");
  expect(tabs()).toEqual(["Download"]);
  expect(previews()).toEqual(["Download"]);
});

it("leaves focus in place when the main tab's button replaces a built preview", () => {
  render();
  clickText("Open item/a");
  act(() => (document.activeElement as HTMLElement).blur());
  click(mainButton);
  expect(tabs()).toEqual(["Assist"]);
  expect(document.activeElement).toBe(document.body);
  // Offering it again opens it, since it was replaced rather than dropped.
  clickText("Open item/a");
  expect(tabs()).toEqual(["Assist", "Item a"]);
});

it("keeps a preview once the user edits a draft only the tab holds", () => {
  render();
  clickText("Open draft");
  expect(previews()).toEqual(["Draft"]);
  clickText("Draft 0");
  expect(previews()).toEqual([]);

  // The next tab opens at the end of the strip rather than discarding the draft.
  clickText("Open settings");
  expect(tabs()).toEqual(["Draft", "Settings"]);
  click('#right-panel [role="tab"]');
  expect(shownContent()).toBe("Draft 1");
});

it("opens a closed preview's id again as a preview, and restores a save without previews as kept tabs", () => {
  render(undefined, "alpha");
  clickText("Open settings");
  keepShown();
  close("Settings");
  clickText("Open settings");
  expect(previews()).toEqual(["Settings"]);

  // Tabs saved before previews existed.
  reload();
  localStorage.setItem(
    "workspace:right-panel-tabs",
    JSON.stringify({
      beta: { open: ["sort", "download"], active: "sort", visible: true, memory: {}, savedAt: 1 },
    }),
  );
  render(undefined, "beta");
  expect(tabs()).toEqual(["Sort", "Download"]);
  expect(previews()).toEqual([]);
});

it("keeps open tabs' state while another shows, and discards it when a tab closes", () => {
  setup();
  clickText("Open settings");
  clickText("Settings 0");
  click('#right-panel [role="tab"]');
  expect(shownContent()).toBe("Assist 0");
  clickText("Open settings");
  expect(shownContent()).toBe("Settings 1");

  close("Settings");
  clickText("Open settings");
  expect(shownContent()).toBe("Settings 0");
});

it("reopens a closed main tab as it was from the title row's button", () => {
  setup();
  clickText("Assist 0");
  openKept("settings");
  click('#right-panel [role="tab"]');
  close("Assist");
  expect(tabs()).toEqual(["Settings"]);

  click(mainButton);
  expect(tabs()).toEqual(["Settings", "Assist"]);
  expect(shownContent()).toBe("Assist 1");
});

it("shows the next tab when the shown one closes, then the launcher, and hides the panel when it closes", () => {
  setup();
  openKept("settings");
  clickText("Open download");
  click('#right-panel [role="tab"]:nth-child(2)');
  expect(selected()).toBe("Settings");

  close("Settings");
  expect(selected()).toBe("Download");
  close("Download");
  expect(selected()).toBe("Assist");
  close("Assist");
  expect(tabs()).toEqual(["New tab"]);
  expect(panelHidden()).toBe(false);
  close("New tab");
  expect(panelHidden()).toBe(true);
  expect(container.querySelector(mainButton)!.getAttribute("aria-pressed")).toBe("false");

  // With no tab open, showing the panel shows the launcher; its main tab's button shows that tab.
  toggleRightPanel();
  expect(panelHidden()).toBe(false);
  expect(tabs()).toEqual(["New tab"]);
  click(mainButton);
  expect(tabs()).toEqual(["Assist"]);
});

it("shows the closed tab's visible neighbor after another open tab drops out of the page", () => {
  setup();
  openKept("download");
  openKept("settings");
  clickText("Open sort");
  clickText("Open download");
  expect(tabs()).toEqual(["Assist", "Download", "Settings", "Sort"]);

  // The settings tab's track is removed, so the page stops listing it.
  render(["assist", "download", "sort"]);
  expect(tabs()).toEqual(["Assist", "Download", "Sort"]);
  const download = container.querySelectorAll<HTMLElement>('#right-panel [role="tab"]')[1];
  download.focus();
  act(() => {
    download.dispatchEvent(new KeyboardEvent("keydown", { key: "Delete", bubbles: true }));
  });
  expect(selected()).toBe("Sort");
  expect(shownContent()).toBe("Sort 0");
  expect(document.activeElement?.textContent).toBe("Sort");
});

it("shows the next tab and moves focus to it when the shown tab drops out with focus inside", () => {
  setup();
  openKept("download");
  openKept("settings");
  clickText("Open sort");
  click('#right-panel [role="tab"]:nth-child(3)');
  expect(selected()).toBe("Settings");
  // Focus is in the settings tab, as on its own Remove track button.
  [...container.querySelectorAll<HTMLButtonElement>("#right-panel button")]
    .find((button) => button.textContent === "Settings 0")!
    .focus();

  // The settings tab's track is removed, so the page stops listing it.
  render(["assist", "download", "sort"]);
  expect(tabs()).toEqual(["Assist", "Download", "Sort"]);
  expect(selected()).toBe("Sort");
  expect(document.activeElement?.getAttribute("role")).toBe("tab");
  expect(document.activeElement?.textContent).toBe("Sort");
});

it("moves focus to the new tab when it replaces a preview whose pane held focus", () => {
  render();
  clickText("Open settings");
  // Focus is in the preview, as in a field the user typed in.
  [...container.querySelectorAll<HTMLButtonElement>("#right-panel button")]
    .find((button) => button.textContent === "Settings 0")!
    .focus();

  // A click that does not focus its button, as in Safari and Firefox on macOS.
  clickText("Open download");
  expect(tabs()).toEqual(["Download"]);
  expect(document.activeElement?.getAttribute("role")).toBe("tab");
  expect(document.activeElement?.textContent).toBe("Download");
});

it("keeps a tab closed whose id the page stopped offering, when it offers it again", () => {
  setup();
  clickText("Open settings");
  expect(tabs()).toEqual(["Assist", "Settings"]);
  // The settings tab's track is removed, then added back with the same id.
  render(["assist", "download", "sort"]);
  render();
  expect(tabs()).toEqual(["Assist"]);
});

it.each(["Delete", "Backspace"])(
  "closes one tab on %s, focusing its neighbor even while held",
  (key) => {
    setup();
    clickText("Open settings");
    const settings = container.querySelectorAll<HTMLElement>('#right-panel [role="tab"]')[1];
    settings.focus();
    act(() => {
      settings.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
    });
    expect(document.activeElement?.textContent).toBe("Assist");
    act(() => {
      document.activeElement!.dispatchEvent(
        new KeyboardEvent("keydown", { key, repeat: true, bubbles: true }),
      );
    });
    expect(tabs()).toEqual(["Assist"]);
  },
);

/** Middle-clicks the tab titled `title`. */
function middleClick(title: string) {
  const tab = [...container.querySelectorAll<HTMLElement>('#right-panel [role="tab"]')].find(
    (element) => element.textContent?.startsWith(title),
  )!;
  act(() => {
    tab.dispatchEvent(new MouseEvent("auxclick", { button: 1, bubbles: true }));
  });
  return tab;
}

it("focuses the tab that shows next when the focused tab closes from a middle click", () => {
  setup();
  clickText("Open settings");
  container.querySelectorAll<HTMLElement>('#right-panel [role="tab"]')[1].focus();
  middleClick("Settings");
  expect(tabs()).toEqual(["Assist"]);
  expect(document.activeElement?.textContent).toBe("Assist");
});

it("focuses the tab that shows next when a middle click closes the tab whose panel holds focus", () => {
  setup();
  clickText("Open settings");
  const button = [...container.querySelectorAll("button")].find(
    (element) => element.textContent === "Settings 0",
  )!;
  button.focus();
  middleClick("Settings");
  expect(tabs()).toEqual(["Assist"]);
  expect(document.activeElement?.textContent).toBe("Assist");
});

it("leaves focus in place when a middle click closes a tab that did not hold it", () => {
  setup();
  clickText("Open settings");
  const opener = [...container.querySelectorAll("button")].find(
    (button) => button.textContent === "Open download",
  )!;
  opener.focus();
  middleClick("Settings");
  expect(tabs()).toEqual(["Assist"]);
  expect(document.activeElement).toBe(opener);
});

it("focuses the tab that shows next when a tab closes from its close button", () => {
  setup();
  clickText("Open settings");
  close("Settings");
  expect(tabs()).toEqual(["Assist"]);
  expect(document.activeElement?.textContent).toBe("Assist");
});

it("keeps the main tab's content in place in the page when it closes, so it reopens as it was", () => {
  setup();
  clickText("Open settings");
  const assist = [
    ...container.querySelectorAll<HTMLElement>('#right-panel [role="tabpanel"]'),
  ].find((panel) => panel.textContent === "Assist 0")!;
  const removed: Node[] = [];
  const observer = new MutationObserver((records) =>
    records.forEach((record) => removed.push(...record.removedNodes)),
  );
  observer.observe(container, { childList: true, subtree: true });
  click('#right-panel [role="tab"]');
  close("Assist");
  // Records arrive asynchronously; take the pending ones before disconnecting drops them.
  observer.takeRecords().forEach((record) => removed.push(...record.removedNodes));
  observer.disconnect();
  expect(tabs()).toEqual(["Settings"]);
  // Moving a node removes and inserts it, which would lose its scroll position.
  expect(removed.some((node) => node.contains(assist))).toBe(false);
  expect(assist.isConnected).toBe(true);
});

it("focuses the launcher when the last tab closes from the keyboard, and the title row's button when it closes", () => {
  setup();
  const assist = container.querySelector<HTMLElement>('#right-panel [role="tab"]')!;
  assist.focus();
  pressDelete(assist);
  expect(tabs()).toEqual(["New tab"]);
  expect(document.activeElement?.textContent).toBe("New tab");

  pressDelete(document.activeElement as HTMLElement);
  expect(panelHidden()).toBe(true);
  expect(document.activeElement).toBe(container.querySelector(mainButton));
});

it("opens one launcher from the new tab button, listing every tab, with focus on the first", () => {
  setup();
  click(newTab);
  expect(tabs()).toEqual(["Assist", "New tab"]);
  expect(selected()).toBe("New tab");
  expect(entries()).toEqual(["Assist", "Settings", "Download", "Sort"]);
  expect(document.activeElement?.getAttribute("role")).toBe("menuitem");
  expect(document.activeElement?.textContent).toBe("Assist");

  click('#right-panel [role="tab"]');
  click(newTab);
  expect(tabs()).toEqual(["Assist", "New tab"]);
  expect(selected()).toBe("New tab");
});

it("opens the tab chosen in the launcher in its place and moves focus to it", () => {
  setup();
  clickText("Open settings");
  click(newTab);
  launch("Download");
  expect(tabs()).toEqual(["Assist", "Settings", "Download"]);
  expect(selected()).toBe("Download");
  expect(document.activeElement?.getAttribute("role")).toBe("tab");
  expect(document.activeElement?.textContent).toBe("Download");

  // A tab that is already open shows, and the launcher closes.
  click(newTab);
  launch("Settings");
  expect(tabs()).toEqual(["Assist", "Settings", "Download"]);
  expect(selected()).toBe("Settings");

  // A tab opened from elsewhere on the page takes the launcher's place too.
  click(newTab);
  clickText("Open sort");
  expect(tabs()).toEqual(["Assist", "Settings", "Download", "Sort"]);
});

it("closes every tab but the main one when the page's scope changes, keeping the main tab's state", () => {
  render(undefined, "alpha");
  click(mainButton);
  clickText("Assist 0");
  openKept("settings");
  clickText("Open download");
  expect(tabs()).toEqual(["Assist", "Settings", "Download"]);

  render(undefined, "beta");
  expect(tabs()).toEqual(["Assist"]);
  expect(shownContent()).toBe("Assist 1");

  // With the main tab closed too, the launcher takes the closed tabs' place.
  clickText("Open settings");
  click('#right-panel [role="tab"]');
  close("Assist");
  expect(tabs()).toEqual(["Settings"]);
  render(undefined, "gamma");
  expect(tabs()).toEqual(["New tab"]);
});

it("moves focus to a tab opened from elsewhere on the page, but not when its own toggle opens it", () => {
  setup();
  clickText("Open settings");
  expect(document.activeElement?.getAttribute("role")).toBe("tab");
  expect(document.activeElement?.textContent).toBe("Settings");

  const toggle = container.querySelector<HTMLButtonElement>(mainButton)!;
  toggle.focus();
  act(() => toggle.click());
  expect(selected()).toBe("Assist");
  expect(document.activeElement).toBe(toggle);
});

it("moves the focused tab with Alt+Shift+Left and Right, keeping its state and the launcher last", () => {
  setup();
  openKept("settings");
  clickText("Settings 0");
  clickText("Open download");
  click(newTab);
  expect(tabs()).toEqual(["Assist", "Settings", "Download", "New tab"]);
  const tab = (title: string) =>
    [...container.querySelectorAll<HTMLElement>('#right-panel [role="tab"]')].find(
      (element) => element.textContent === title,
    )!;
  const move = (title: string, key: "ArrowLeft" | "ArrowRight") => {
    tab(title).focus();
    act(() => {
      document.activeElement!.dispatchEvent(
        new KeyboardEvent("keydown", { key, altKey: true, shiftKey: true, bubbles: true }),
      );
    });
  };

  move("Download", "ArrowLeft");
  move("Download", "ArrowLeft");
  expect(tabs()).toEqual(["Download", "Assist", "Settings", "New tab"]);
  expect(document.activeElement?.textContent).toBe("Download");
  // Its element keeps its place in the page as its neighbors move past, so in a scrolled strip
  // only scrolling brings its new place into view.
  expect(scrolledIntoView.at(-1)).toBe(tab("Download"));
  expect(selected()).toBe("New tab");
  // Focus stays on the moved tab, so the panel says where it went. Places count the tabs that
  // move, not the launcher, which stays last.
  expect(
    [...container.querySelectorAll('#right-panel [role="status"]')].map(
      (region) => region.textContent,
    ),
  ).toContain("Moved the Download tab to place 1 of 3.");
  // The ends stay put: nothing moves before the first tab, and nothing passes the launcher.
  move("Download", "ArrowLeft");
  move("Settings", "ArrowRight");
  move("New tab", "ArrowLeft");
  expect(tabs()).toEqual(["Download", "Assist", "Settings", "New tab"]);

  move("Settings", "ArrowLeft");
  expect(tabs()).toEqual(["Download", "Settings", "Assist", "New tab"]);
  expect(document.activeElement?.textContent).toBe("Settings");
  move("Download", "ArrowRight");
  expect(tabs()).toEqual(["Settings", "Download", "Assist", "New tab"]);
  expect(document.activeElement?.textContent).toBe("Download");
  click('#right-panel [role="tab"]:nth-child(1)');
  expect(shownContent()).toBe("Settings 1");
  // The next tab still opens in the launcher's place, at the end.
  click(newTab);
  launch("Sort");
  expect(tabs()).toEqual(["Settings", "Download", "Assist", "Sort"]);
});

it("keeps what each tab remembers after it closes, for each scope", () => {
  render(undefined, "alpha");
  clickText("Open sort");
  clickText("Sort 0");
  close("Sort");
  clickText("Open sort");
  expect(shownContent()).toBe("Sort 1");
  // Each tab remembers its own value.
  clickText("Open download");
  expect(shownContent()).toBe("Download 0");

  render(undefined, "beta");
  clickText("Open sort");
  expect(shownContent()).toBe("Sort 0");

  render(undefined, "alpha");
  clickText("Open sort");
  expect(shownContent()).toBe("Sort 1");
});

it("restores each scope's tabs, their order, the shown tab, the panel, and what tabs remembered", () => {
  render(undefined, "alpha");
  openKept("sort");
  clickText("Sort 0");
  openKept("download");
  clickText("Open item/a");
  const sort = [...container.querySelectorAll<HTMLElement>('#right-panel [role="tab"]')].find(
    (tab) => tab.textContent === "Sort",
  )!;
  sort.focus();
  act(() => {
    sort.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowRight",
        altKey: true,
        shiftKey: true,
        bubbles: true,
      }),
    );
  });
  click('#right-panel [role="tab"]:nth-child(1)');
  expect(tabs()).toEqual(["Download", "Sort", "Item a"]);
  expect(selected()).toBe("Download");

  // A scope with nothing saved keeps only the main tab, here closed, so the launcher shows.
  render(undefined, "beta");
  expect(tabs()).toEqual(["New tab"]);
  toggleRightPanel();
  expect(panelHidden()).toBe(true);

  render(undefined, "alpha");
  expect(panelHidden()).toBe(false);
  expect(tabs()).toEqual(["Download", "Sort", "Item a"]);
  expect(selected()).toBe("Download");
  // Which tabs are previews too.
  expect(previews()).toEqual(["Item a"]);

  // A reload restores them too, and a tab whose item is gone drops out.
  items = new Set(["b"]);
  reload();
  render(undefined, "alpha");
  expect(panelHidden()).toBe(false);
  expect(tabs()).toEqual(["Download", "Sort"]);
  click('#right-panel [role="tab"]:nth-child(2)');
  expect(shownContent()).toBe("Sort 1");

  // The panel's visibility is the scope's too.
  toggleRightPanel();
  reload();
  render(undefined, "alpha");
  expect(panelHidden()).toBe(true);
  toggleRightPanel();
  expect(tabs()).toEqual(["Download", "Sort"]);
  expect(selected()).toBe("Sort");
});

it("hydrates the server's page before restoring a scope's saved tabs", () => {
  render(undefined, "alpha");
  clickText("Open sort");
  clickText("Sort 0");
  reload();

  // The server renders with a scope but no storage.
  vi.stubGlobal("localStorage", undefined);
  const html = renderToString(page(undefined, "alpha"));
  vi.unstubAllGlobals();
  container = document.createElement("div");
  container.innerHTML = html;
  document.body.append(container);
  const errors: unknown[] = [];
  act(() => {
    root = hydrateRoot(container, page(undefined, "alpha"), {
      onRecoverableError: (error) => errors.push(error),
    });
  });
  expect(errors).toEqual([]);
  expect(tabs()).toEqual(["Sort"]);
  expect(panelHidden()).toBe(false);
  expect(shownContent()).toBe("Sort 1");
});

it("restores nothing without a scope", () => {
  setup();
  clickText("Open sort");
  reload();
  render();
  expect(panelHidden()).toBe(true);
  expect(tabs()).toEqual(["New tab"]);
});

it("builds a tab the page does not list from its id, and drops it once it cannot be built", () => {
  render(undefined, "alpha");
  openKept("item/a");
  clickText("Open item/b");
  clickText("Item b 0");
  expect(tabs()).toEqual(["Item a", "Item b"]);
  expect(shownContent()).toBe("Item b 1");
  // The launcher offers only the tabs the page lists.
  click(newTab);
  expect(entries()).toEqual(["Assist", "Settings", "Download", "Sort"]);

  // Item a is gone, as a removed track's settings would be.
  items = new Set(["b"]);
  render(undefined, "alpha");
  expect(tabs()).toEqual(["Item b", "New tab"]);
  clickText("Open item/a");
  expect(tabs()).toEqual(["Item b"]);

  render(undefined, "beta");
  expect(tabs()).toEqual(["New tab"]);
});
