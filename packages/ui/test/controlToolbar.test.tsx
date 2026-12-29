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
const topSuggestion = {
  type: "Gene",
  title: "Top",
  domain: { chromosome: "chr1", start: 40, end: 60 },
};
// Stands in for GenomeSearch's list: Enter that the box doesn't claim picks the top suggestion.
vi.mock("@weng-lab/ui-components", () => ({
  GenomeSearch: (props: NonNullable<typeof searchProps.current>) => {
    searchProps.current = props;
    const Go = props.slots?.button ?? "button";
    const input = props.slotProps?.input;
    return (
      <div
        {...props.slotProps?.box}
        role="presentation"
        onKeyDown={(event) => {
          const claimed = (event as typeof event & { defaultMuiPrevented?: boolean })
            .defaultMuiPrevented;
          if (event.key === "Enter" && !claimed) props.onResultSelect?.(topSuggestion);
        }}
      >
        <div role="presentation" onKeyDown={input?.onKeyDown}>
          <input aria-label="Search text" ref={input?.inputRef} />
        </div>
        <Go {...props.slotProps?.button} />
        <button onClick={() => props.onResultSelect?.(topSuggestion)}>Submit test result</button>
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
    searchProps.current!.onResultSelect!({
      type: "Coordinate",
      domain: { chromosome: "chr1", start: 101, end: 200 },
    }),
  );
  expect(store.getState().region).toEqual({ chromosome: "chr1", start: 100, end: 200 });
  expect(container.textContent).toContain("chr1:101-200");

  click("Edit region chr1:101-200");
  act(() =>
    searchProps.current!.onResultSelect!({
      type: "SNP",
      domain: { chromosome: "chr1", start: 300, end: 301 },
    }),
  );
  expect(store.getState().region).toEqual({ chromosome: "chr1", start: 300, end: 301 });
});

function type(value: string) {
  const input = container.querySelector<HTMLInputElement>("[aria-label='Search text']")!;
  act(() => {
    input.value = value;
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  return input;
}

function pressEnter(input: HTMLInputElement) {
  act(() => {
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
  });
}

it("asks the list to highlight its top suggestion and keep typed text on blur", () => {
  mount();
  click("Edit region chr1:21-40");
  expect(searchProps.current).toMatchObject({ autoHighlight: true, clearOnBlur: false });
});

it("goes to typed coordinates on Enter without waiting for a suggestion", () => {
  const store = mount();
  click("Edit region chr1:21-40");
  pressEnter(type("chr1:101-200"));
  expect(store.getState().region).toEqual({ chromosome: "chr1", start: 100, end: 200 });
  expect(container.querySelector("[aria-label='Cancel region search']")).toBeNull();
});

it("goes to the top suggestion on Enter when the text isn't coordinates", () => {
  const store = mount();
  click("Edit region chr1:21-40");
  pressEnter(type("Top"));
  expect(store.getState().region).toEqual({ chromosome: "chr1", start: 40, end: 60 });
});

it("goes to a picked suggestion at once and ignores an emptied box", () => {
  const store = mount();
  click("Edit region chr1:21-40");
  act(() => searchProps.current!.onResultSelect!(null));
  expect(container.querySelector("[aria-label='Cancel region search']")).not.toBeNull();
  click("Submit test result");
  expect(store.getState().region).toEqual({ chromosome: "chr1", start: 40, end: 60 });
  expect(container.querySelector("[aria-label='Cancel region search']")).toBeNull();
});

it("makes Go do what Enter does and keeps focus in the box", () => {
  const store = mount();
  click("Edit region chr1:21-40");
  const go = () =>
    container.querySelector<HTMLButtonElement>("[aria-label='Go to search result']")!;
  expect(go().disabled).toBe(true);
  type("  ");
  expect(go().disabled).toBe(true);

  type("chr1:301-400");
  const mouseDown = new MouseEvent("mousedown", { bubbles: true, cancelable: true });
  act(() => {
    go().dispatchEvent(mouseDown);
  });
  expect(mouseDown.defaultPrevented).toBe(true);
  click("Go to search result");
  expect(store.getState().region).toEqual({ chromosome: "chr1", start: 300, end: 400 });

  click("Edit region chr1:301-400");
  type("Top");
  click("Go to search result");
  expect(store.getState().region).toEqual({ chromosome: "chr1", start: 40, end: 60 });
});

it("keeps the box open with its text when typed coordinates are rejected", () => {
  const store = mount();
  click("Edit region chr1:21-40");
  const input = type("chrUnknown:1-10");
  pressEnter(input);
  expect(store.getState().region).toEqual({ chromosome: "chr1", start: 20, end: 40 });
  expect(container.querySelector("[aria-label='Cancel region search']")).not.toBeNull();
  expect(input.value).toBe("chrUnknown:1-10");
  expect(container.textContent).toContain("chrUnknown");
});

it("keeps malformed coordinates in the box with their error instead of a suggestion", () => {
  const store = mount();
  click("Edit region chr1:21-40");
  for (const value of ["chr1:1,2-500", "chr1:0-100"]) {
    const input = type(value);
    pressEnter(input);
    expect(store.getState().region).toEqual({ chromosome: "chr1", start: 20, end: 40 });
    expect(container.querySelector("[aria-label='Cancel region search']")).not.toBeNull();
    expect(input.value).toBe(value);
    expect(container.textContent).toContain(`received "${value}"`);
  }
  click("Go to search result");
  expect(store.getState().region).toEqual({ chromosome: "chr1", start: 20, end: 40 });
});

it("resolves a typed chromosome that differs only in case from the assembly's", () => {
  const store = createBrowserStore({
    assembly: { id: "test", chromosomes: { chr1: 1000, chrX: 1000 } },
    region: { chromosome: "chr1", start: 20, end: 40 },
    trackWidth: 500,
  });
  mount({ browserStore: store });
  click("Edit region chr1:21-40");
  pressEnter(type("chrx:101-200"));
  expect(store.getState().region).toEqual({ chromosome: "chrX", start: 100, end: 200 });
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
    searchProps.current!.onResultSelect!({ domain } as Parameters<
      NonNullable<NonNullable<typeof searchProps.current>["onResultSelect"]>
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
