// @vitest-environment jsdom

import { createBrowserStore } from "@weng-lab/genomebrowser";
import { act, type ComponentProps } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import {
  ControlToolbar,
  RegionControls,
  NavigationControls,
  InteractionControls,
  ManagementControls,
  type ControlToolbarProps,
} from "../src/lib";

const searchProps = vi.hoisted(() => ({
  current: undefined as
    | ComponentProps<typeof import("@weng-lab/ui-components").GenomeSearch>
    | undefined,
}));
vi.mock("@weng-lab/ui-components", () => ({
  GenomeSearch: (props: NonNullable<typeof searchProps.current>) => {
    searchProps.current = props;
    const Go = props.slots?.button ?? "button";
    return (
      <div {...props.slotProps?.box}>
        <input aria-label="Search text" />
        <Go {...props.slotProps?.button} />
        <button
          onClick={() =>
            props.onSearchSubmit?.({
              type: "Gene",
              domain: { chromosome: "chr1", start: 40, end: 60 },
            })
          }
        >
          Submit test result
        </button>
      </div>
    );
  },
}));

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;
let root: Root;
let container: HTMLDivElement;
afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
});

function mount(props: Partial<ControlToolbarProps> = {}) {
  const browserStore = createBrowserStore({
    assembly: { id: "test", chromosomes: { chr1: 1000 } },
    region: { chromosome: "chr1", start: 20, end: 40 },
    trackWidth: 500,
  });
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() =>
    root.render(
      <ControlToolbar
        browserStore={browserStore}
        search={{ assembly: "mm10", graphqlUrl: "/custom-search", queries: ["Coordinate"] }}
        {...props}
      />,
    ),
  );
  return browserStore;
}

function click(label: string) {
  const button = Array.from(container.querySelectorAll("button")).find(
    (element) => element.getAttribute("aria-label") === label || element.textContent === label,
  );
  expect(button).toBeDefined();
  act(() => button!.click());
}

it("connects pan and search to the provided store and forwards host search configuration", () => {
  const store = mount();
  click("Pan right");
  expect(store.getState().region).toEqual({ chromosome: "chr1", start: 25, end: 45 });
  click("Edit region chr1:26-45");
  expect(searchProps.current).toMatchObject({
    assembly: "mm10",
    graphqlUrl: "/custom-search",
    queries: ["Coordinate"],
  });
  click("Submit test result");
  expect(store.getState().region).toEqual({ chromosome: "chr1", start: 40, end: 60 });
  expect(container.textContent).toContain("chr1:41-60");
});

it("displays and copies the region as one-based text", async () => {
  const writeText = vi.fn<(text: string) => Promise<void>>().mockResolvedValue();
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
  try {
    mount();
    expect(container.textContent).toContain("chr1:21-40");
    const copy = container.querySelector<HTMLButtonElement>(
      'button[aria-label="Copy current region"]',
    );
    await act(async () => copy!.click());
    expect(writeText).toHaveBeenCalledWith("chr1:21-40");
  } finally {
    Reflect.deleteProperty(navigator, "clipboard");
  }
});

it("converts coordinate search positions while preserving feature result domains", () => {
  const store = mount();
  click("Edit region chr1:21-40");
  act(() =>
    searchProps.current!.onSearchSubmit({
      type: "Coordinate",
      domain: { chromosome: "chr1", start: 101, end: 200 },
    }),
  );
  expect(store.getState().region).toEqual({ chromosome: "chr1", start: 100, end: 200 });
  expect(container.textContent).toContain("chr1:101-200");

  click("Edit region chr1:101-200");
  act(() =>
    searchProps.current!.onSearchSubmit({
      type: "SNP",
      domain: { chromosome: "chr1", start: 300, end: 301 },
    }),
  );
  expect(store.getState().region).toEqual({ chromosome: "chr1", start: 300, end: 301 });
});

it("enables Go only while the search text names the chosen result", () => {
  mount();
  click("Edit region chr1:21-40");
  const go = () =>
    container.querySelector<HTMLButtonElement>("[aria-label='Go to search result']")!;
  const type = (value: string) => {
    const input = container.querySelector<HTMLInputElement>("[aria-label='Search text']")!;
    act(() => {
      input.value = value;
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
  };
  expect(go().disabled).toBe(true);
  const snp = { type: "SNP", title: "rs123", domain: { chromosome: "chr1", start: 300, end: 301 } };
  act(() => searchProps.current!.onResultSelect!(snp));
  expect(go().disabled).toBe(false);
  type("rs1234");
  expect(go().disabled).toBe(true);
  type("RS123");
  expect(go().disabled).toBe(false);
  click("Cancel region search");
  click("Edit region chr1:21-40");
  expect(go().disabled).toBe(true);
});

it("omits management controls without callbacks", () => {
  mount();
  expect(container.textContent).not.toContain("Manage");
});

it("shows only supplied management actions and calls the host", () => {
  const onSelectTracks = vi.fn();
  const onSortTracks = vi.fn();
  mount({ onSelectTracks, onSortTracks });
  click("Manage tracks");
  expect(onSelectTracks).toHaveBeenCalledOnce();
  click("Sort tracks");
  expect(onSortTracks).toHaveBeenCalledOnce();
  expect(container.querySelector('[aria-label="Manage highlights"]')).toBeNull();
  expect(container.querySelector('[aria-label="Download image"]')).toBeNull();
});

it("passes the download action through the toolbar", () => {
  const onDownloadImage = vi.fn();
  mount({ onDownloadImage });
  click("Download image");
  expect(onDownloadImage).toHaveBeenCalledOnce();
});

it.each(["Pan magnitude", "Zoom magnitude"])(
  "hides the %s tooltip while its options are open",
  async (label) => {
    vi.useFakeTimers();
    try {
      mount();
      const select = container.querySelector<HTMLElement>(
        `[role="combobox"][aria-label="${label}"]`,
      )!;
      expect(select).not.toBeNull();
      await act(async () => {
        select.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
        await vi.advanceTimersByTimeAsync(1000);
      });
      expect(document.querySelector('[role="tooltip"]')).not.toBeNull();
      await act(async () => {
        select.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0 }));
      });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1000);
      });
      expect(document.querySelector('[role="listbox"]')).not.toBeNull();
      expect(document.querySelector('[role="tooltip"]')).toBeNull();
      const option = document.querySelector<HTMLElement>('[role="option"]')!;
      act(() => option.click());
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1000);
      });
      expect(document.querySelector('[role="listbox"]')).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  },
);

it("composes standalone sections without a toolbar and isolates stores", () => {
  const first = mount();
  const second = createBrowserStore({
    assembly: { id: "test", chromosomes: { chr1: 100 } },
    region: { chromosome: "chr1", start: 60, end: 80 },
    trackWidth: 500,
  });
  const onManageHighlights = vi.fn();
  act(() =>
    root.render(
      <div>
        <ManagementControls onManageHighlights={onManageHighlights} />
        <InteractionControls browserStore={first} />
        <NavigationControls browserStore={first} />
        <RegionControls
          browserStore={second}
          search={{ assembly: "mm10", graphqlUrl: "/custom-search", queries: ["Coordinate"] }}
        />
      </div>,
    ),
  );
  expect(container.querySelector('[aria-label="Genome browser controls"]')).toBeNull();
  click("Pan right");
  expect(first.getState().region).toEqual({ chromosome: "chr1", start: 25, end: 45 });
  expect(second.getState().region).toEqual({ chromosome: "chr1", start: 60, end: 80 });
  click("Highlight");
  expect(first.getState().selectionMode).toBe("highlight");
  expect(second.getState().selectionMode).toBe("pan");
  click("Edit region chr1:61-80");
  click("Submit test result");
  expect(second.getState().region).toEqual({ chromosome: "chr1", start: 40, end: 60 });
  expect(first.getState().region).toEqual({ chromosome: "chr1", start: 25, end: 45 });
  click("Manage highlights");
  expect(onManageHighlights).toHaveBeenCalledOnce();
});

it("places host actions inside navigation and management groups", () => {
  const recenter = vi.fn();
  const selectBlock = vi.fn();
  mount({
    navigationActions: <button onClick={recenter}>Recenter</button>,
    managementActions: <button onClick={selectBlock}>Select LD Block</button>,
  });
  const group = (title: string) =>
    [...container.querySelectorAll("fieldset")].find(
      (element) => element.querySelector("legend")?.textContent === title,
    );
  expect(group("Navigate")?.textContent).toContain("Recenter");
  expect(group("Manage")?.textContent).toContain("Select LD Block");
  click("Recenter");
  click("Select LD Block");
  expect(recenter).toHaveBeenCalledOnce();
  expect(selectBlock).toHaveBeenCalledOnce();
});

it("keeps rejected searches open and reports the validation error", () => {
  const store = mount();
  click("Edit region chr1:21-40");
  const editor = container.querySelector("[aria-label='Cancel region search']");
  const domain = { chromosome: "chrUnknown", start: 40, end: 60 };
  const rejected = store.getState().setRegion(domain);
  expect(rejected.ok).toBe(false);
  act(() =>
    searchProps.current!.onSearchSubmit({ domain } as Parameters<
      NonNullable<typeof searchProps.current>["onSearchSubmit"]
    >[0]),
  );
  expect(container.querySelector("[aria-label='Cancel region search']")).toBe(editor);
  expect(store.getState().region).toEqual({ chromosome: "chr1", start: 20, end: 40 });
  if (!rejected.ok) expect(container.textContent).toContain(rejected.error);
  click("Submit test result");
  expect(store.getState().region).toEqual({ chromosome: "chr1", start: 40, end: 60 });
  expect(container.querySelector("[aria-label='Cancel region search']")).toBeNull();
});

it("lets Escape reach the host when closed and consumes it only while editing", async () => {
  vi.useFakeTimers();
  try {
    mount();
    const hostKeyDown = vi.fn();
    document.addEventListener("keydown", hostKeyDown);
    try {
      const copy = container.querySelector<HTMLButtonElement>(
        "[aria-label='Copy current region']",
      )!;
      act(() => {
        copy.focus();
        copy.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(32);
      });
      expect(hostKeyDown).toHaveBeenCalledOnce();
      expect(document.activeElement).toBe(copy);
      click("Edit region chr1:21-40");
      const cancel = container.querySelector<HTMLButtonElement>(
        "[aria-label='Cancel region search']",
      )!;
      act(() => {
        cancel.focus();
        cancel.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(32);
      });
      expect(hostKeyDown).toHaveBeenCalledOnce();
      expect(container.querySelector("[aria-label='Cancel region search']")).toBeNull();
      expect(document.activeElement?.getAttribute("aria-label")).toBe("Edit region chr1:21-40");
    } finally {
      document.removeEventListener("keydown", hostKeyDown);
    }
  } finally {
    vi.useRealTimers();
  }
});
