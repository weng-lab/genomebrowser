// @vitest-environment jsdom

import Add from "@mui/icons-material/Add";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  BarButton,
  SelectionToolbar,
} from "../../features/collections/components/SelectionToolbar";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

let root: Root | undefined;
let container: HTMLDivElement | undefined;

beforeEach(() => {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  root = undefined;
  container = undefined;
  vi.restoreAllMocks();
});

/**
 * Lay the bar out with its labels shown or hidden: jsdom applies no container queries, and a
 * hidden label is one with no boxes.
 */
function labelsShown(shown: boolean) {
  vi.spyOn(Element.prototype, "getClientRects").mockImplementation(
    () => (shown ? [new DOMRect(0, 0, 40, 16)] : []) as unknown as DOMRectList,
  );
}

function renderBar({ menuOpen = false }: { menuOpen?: boolean } = {}) {
  act(() =>
    root!.render(
      <SelectionToolbar labelsFrom={600}>
        <BarButton icon={<Add />} label="2 selected" alwaysLabeled />
        <BarButton
          icon={<Add />}
          label="Copy to"
          name="Copy to collection"
          popup="menu"
          open={menuOpen}
        />
        <BarButton icon={<Add />} label="Move to" name="Move to collection" />
        <BarButton icon={<Add />} label="Remove" disabled />
      </SelectionToolbar>,
    ),
  );
}

const tooltip = () => document.querySelector('[role="tooltip"]')?.textContent ?? null;
const tooltips = () =>
  [...document.querySelectorAll('[role="tooltip"]')].map((element) => element.textContent);
const button = (name: string) => document.querySelector<HTMLElement>(`[aria-label="${name}"]`)!;

/** Point at an element, as hovering it does, then away again. */
const hover = (element: Element) =>
  act(() => {
    element.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
  });
// React makes its mouseleave from the browser's mouseout.
const leave = (element: Element) =>
  act(() => {
    element.dispatchEvent(
      new MouseEvent("mouseout", { bubbles: true, relatedTarget: document.body }),
    );
  });
const pause = (ms: number) =>
  act(
    () =>
      new Promise<void>((resolve) => {
        setTimeout(resolve, ms);
      }),
  );
/** Whether a tooltip shows, waiting out its closing transition. */
const noTooltip = () => vi.waitFor(() => expect(tooltip()).toBeNull());

it("names an icon alone at once when hovered, until the pointer leaves", async () => {
  labelsShown(false);
  renderBar();
  hover(button("Copy to collection"));
  expect(tooltip()).toBe("Copy to collection");
  leave(button("Copy to collection"));
  await noTooltip();
});

it("names a disabled icon too, from around it", () => {
  labelsShown(false);
  renderBar();
  const remove = button("Remove");
  expect(remove).toHaveProperty("disabled", true);
  hover(remove.parentElement!);
  expect(tooltip()).toBe("Remove");
});

it("names one icon at a time, the one hovered over the one focused", async () => {
  labelsShown(false);
  renderBar();
  act(() => button("Copy to collection").focus());
  expect(tooltips()).toEqual(["Copy to collection"]);
  hover(button("Move to collection"));
  await vi.waitFor(() => expect(tooltips()).toEqual(["Move to collection"]));
  // Copy keeps focus, and pointing back at it names it again.
  expect(document.activeElement).toBe(button("Copy to collection"));
  hover(button("Copy to collection"));
  await vi.waitFor(() => expect(tooltips()).toEqual(["Copy to collection"]));
});

it("leaves a button with its label shown, or one always labeled, unnamed", () => {
  labelsShown(true);
  renderBar();
  hover(button("Copy to collection"));
  expect(tooltip()).toBeNull();
  labelsShown(false);
  hover(document.querySelector('[aria-label="2 selected"]')!);
  expect(tooltip()).toBeNull();
});

it("doesn't name a button over the menu it opened, or again once the menu closes", async () => {
  labelsShown(false);
  renderBar({ menuOpen: true });
  hover(button("Copy to collection"));
  expect(tooltip()).toBeNull();

  // Hovered and named, then clicked open, left for the menu, and the menu chosen from and closed.
  renderBar();
  hover(button("Copy to collection"));
  expect(tooltip()).toBe("Copy to collection");
  act(() => button("Copy to collection").click());
  renderBar({ menuOpen: true });
  leave(button("Copy to collection"));
  // Choosing from the menu takes longer than the tooltip's closing wait.
  await pause(50);
  renderBar();
  await noTooltip();
  // Still closed after the closing transition's length, rather than shown again.
  await pause(300);
  expect(tooltip()).toBeNull();
});
