import { act } from "react";
import { expect, vi } from "vitest";

// Keep real I/O and the simulated file timeout on the same polling cadence.
const realSetTimeout = setTimeout;

/**
 * Wait for a rendered change, including debounced saves. React flushes effects as act closes,
 * so check the result between acts. Advancing timers outside act leaves grid updates pending.
 */
export async function waitForUi<T>(check: () => T): Promise<T> {
  const deadline = vi.getRealSystemTime() + 4000;
  const interval = 50;
  for (;;) {
    try {
      return check();
    } catch (error) {
      if (vi.getRealSystemTime() >= deadline) throw error;
    }
    await act(async () => {
      if (vi.isFakeTimers()) await vi.advanceTimersByTimeAsync(interval);
      await new Promise<void>((resolve) => {
        realSetTimeout(resolve, interval);
      });
    });
  }
}

export async function click(element: Element | null | undefined) {
  expect(element).toBeTruthy();
  await act(async () => (element as HTMLElement).click());
}

/** Types a value into a field in place of its own, or chooses it in a native select. */
export async function enter(
  element: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement,
  value: string,
) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(element), "value")!.set!.call(
      element,
      value,
    );
    const event = element instanceof HTMLSelectElement ? "change" : "input";
    element.dispatchEvent(new Event(event, { bubbles: true }));
  });
}

/** The control in `within` that `label` labels, whether or not it's marked required. */
export function field(within: Element, label: string) {
  const labelElement = [...within.querySelectorAll("label")].find(
    (element) => element.textContent.replace(/\s*\*$/, "") === label,
  );
  expect(labelElement, `a field labeled ${label}`).toBeDefined();
  return within.querySelector<HTMLInputElement & HTMLSelectElement>(
    `[id="${labelElement!.htmlFor}"]`,
  )!;
}

/** Leaves a field, as Tab or a click elsewhere does. */
export async function leave(element: Element) {
  await act(async () => element.dispatchEvent(new FocusEvent("focusout", { bubbles: true })));
}

export async function press(element: Element, key: string) {
  await act(async () =>
    element.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true })),
  );
}

export const button = (label: string, within: ParentNode = document) =>
  [...within.querySelectorAll("button")].find(
    (each) => each.textContent === label || each.getAttribute("aria-label") === label,
  );

export const menuItem = (label: string) =>
  [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(
    (item) => item.textContent.trim() === label,
  );
