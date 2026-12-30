import { act } from "react";

/** Use the label association for text fields and checkboxes, including required fields. */
export function findField(scope: ParentNode, name: string) {
  return Array.from(scope.querySelectorAll("input")).find((candidate) =>
    Array.from(candidate.labels ?? []).some(
      (label) => label.textContent?.replace(/\s*\*$/, "").trim() === name,
    ),
  );
}

export function field(scope: ParentNode, name: string) {
  const input = findField(scope, name);
  if (!input) throw new Error(`No input labeled "${name}"`);
  return input;
}

export function typeInto(input: HTMLInputElement, value: string) {
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

export async function enter(input: HTMLInputElement, value: string) {
  typeInto(input, value);
  await act(async () => {
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
  });
}

export function selectField(scope: ParentNode, name: string) {
  return Array.from(scope.querySelectorAll<HTMLElement>('[role="combobox"]')).find((element) =>
    element
      .getAttribute("aria-labelledby")
      ?.split(" ")
      .some((id) => document.getElementById(id)?.textContent?.trim() === name),
  );
}

export async function choose(scope: ParentNode, name: string, value: string) {
  const select = selectField(scope, name) ?? field(scope, name);
  await act(async () => {
    select.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, key: "ArrowDown" }));
  });
  const option = Array.from(document.querySelectorAll<HTMLElement>('[role="option"]')).find(
    (item) => item.textContent === value,
  );
  if (!option) throw new Error(`No "${value}" option for "${name}"`);
  await act(async () => option.click());
}

export function button(scope: ParentNode, name: string) {
  const element = Array.from(scope.querySelectorAll("button")).find(
    (item) => (item.getAttribute("aria-label") ?? item.textContent) === name,
  );
  if (!element) throw new Error(`No button named "${name}"`);
  return element;
}
