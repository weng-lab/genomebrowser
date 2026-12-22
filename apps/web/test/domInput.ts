import { act } from "react";
import { expect } from "vitest";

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
