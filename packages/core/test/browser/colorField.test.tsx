// @vitest-environment jsdom

import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ColorField } from "../../src/browser/settings/ColorField";
import type { DraftCommitResult } from "../../src/browser/settings/draftInput";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

let container: HTMLDivElement | undefined;
let root: Root | undefined;

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  container = undefined;
  root = undefined;
  vi.useRealTimers();
});

describe("ColorField", () => {
  it("commits normalized manual values only on blur or Enter and cancels drafts on Escape", () => {
    vi.useFakeTimers();
    const onCommit = vi.fn<(color: string) => DraftCommitResult>(() => ({ ok: true }));
    mount(<RequiredHarness initialValue="#123456" onCommit={onCommit} />);
    const input = getInput("Track color");

    typeInto(input, "#abc");
    expect(input.value).toBe("#abc");
    expect(document.body.textContent).toContain("Enter a six-digit hexadecimal color");
    act(() => {
      vi.advanceTimersByTime(1_000);
    });
    expect(onCommit).not.toHaveBeenCalled();

    typeInto(input, "#a1b2c3");
    keyDown(input, "Enter");
    expect(onCommit).toHaveBeenLastCalledWith("#A1B2C3");
    expect(input.value).toBe("#A1B2C3");

    typeInto(input, "not a color");
    keyDown(input, "Escape");
    expect(input.value).toBe("#A1B2C3");

    typeInto(input, "#fedcba");
    blur(input);
    expect(onCommit).toHaveBeenLastCalledWith("#FEDCBA");
  });

  it("shows a color that isn't six-digit hex without throwing, and replaces it with hex", () => {
    const onCommit = vi.fn<(color: string) => DraftCommitResult>(() => ({ ok: true }));
    mount(<ColorField label="Track color" value="red" onCommit={onCommit} />);
    expect(getInput("Track color").value).toBe("red");

    click(getButton("Open Track color color picker"));
    const hue = getPickerSlider("Hue");
    keyDown(hue, "ArrowRight");
    keyUp(hue, "ArrowRight");

    expect(onCommit).toHaveBeenCalledOnce();
    expect(onCommit.mock.calls[0]?.[0]).toMatch(/^#[0-9A-F]{6}$/);
  });

  it("fails constraint validation while its draft is unusable, so a form won't submit it", () => {
    mount(<RequiredHarness initialValue="#123456" onCommit={() => ({ ok: true })} />);
    const input = getInput("Track color");

    typeInto(input, "#12");
    expect(input.validity.valid).toBe(false);
    expect(input.validationMessage).toContain("Enter a six-digit hexadecimal color");

    typeInto(input, "#654321");
    blur(input);
    expect(input.validity.valid).toBe(true);
  });

  it("lets Escape reach the surrounding dialog when there is no draft to cancel", () => {
    const outside = vi.fn();
    mount(
      <div onKeyDown={(event) => outside(event.key)}>
        <RequiredHarness initialValue="#123456" onCommit={() => ({ ok: true })} />
      </div>,
    );
    const input = getInput("Track color");

    keyDown(input, "Escape");
    expect(outside).toHaveBeenCalledWith("Escape");

    outside.mockClear();
    typeInto(input, "#abc");
    keyDown(input, "Escape");
    expect(outside).not.toHaveBeenCalled();
    expect(input.value).toBe("#123456");
  });

  it("leaves Enter on the picker button alone so the browser can open the picker", () => {
    const onCommit = vi.fn<(color: string) => DraftCommitResult>(() => ({ ok: true }));
    mount(<RequiredHarness initialValue="#123456" onCommit={onCommit} />);

    // jsdom doesn't turn Enter on a button into a click, so check that nothing cancels it.
    const enter = new KeyboardEvent("keydown", { bubbles: true, cancelable: true, key: "Enter" });
    act(() => {
      getButton("Open Track color color picker").dispatchEvent(enter);
    });

    expect(enter.defaultPrevented).toBe(false);
    expect(onCommit).not.toHaveBeenCalled();
  });

  it("keeps a rejected manual draft over external updates until disabled", () => {
    const onCommit = (): DraftCommitResult => ({
      ok: false,
      code: "INVALID_TRACK",
      error: "Core rejected this color.",
    });
    const field = (value: string, disabled = false) => (
      <ColorField label="Track color" value={value} onCommit={onCommit} disabled={disabled} />
    );
    mount(field("#123456"));
    const input = getInput("Track color");
    typeInto(input, "#abcdef");
    keyDown(input, "Enter");
    expect(document.body.textContent).toContain("Core rejected this color.");

    rerender(field("#AABBCC"));
    expect(getInput("Track color").value).toBe("#abcdef");
    expect(getInput("Track color").getAttribute("aria-invalid")).toBe("true");
    rerender(field("#AABBCC", true));
    expect(getInput("Track color").value).toBe("#AABBCC");
  });

  it("opens the visual controls, focuses the picker, and restores focus when closed", () => {
    mount(<ColorField label="Track color" value="#FF0000" onCommit={() => ({ ok: true })} />);
    const opener = getButton("Open Track color color picker");

    click(opener);

    const picker = getPicker();
    const focus = document.activeElement;
    expect(focus).not.toBe(document.body);
    expect(picker.contains(focus) || focus?.contains(picker)).toBe(true);
    const saturation = getPickerSlider("Color");
    expect(saturation.getAttribute("aria-valuetext")).toContain("Saturation 100%");
    expect(getPickerSlider("Hue").getAttribute("aria-valuenow")).toBe("0");

    act(() => getPickerSlider("Hue").focus());
    keyDown(getPickerSlider("Hue"), "Escape");
    expect(document.activeElement).toBe(opener);
  });

  it("previews picker changes live and commits normalized colors", () => {
    const onCommit = vi.fn<(color: string) => DraftCommitResult>(() => ({ ok: true }));
    mount(<RequiredHarness initialValue="#FF0000" onCommit={onCommit} />);
    click(getButton("Open Track color color picker"));

    const hue = getPickerSlider("Hue");
    keyDown(hue, "ArrowRight");
    keyUp(hue, "ArrowRight");

    expect(onCommit).toHaveBeenCalledOnce();
    expect(onCommit).toHaveBeenLastCalledWith("#FF4D00");
    expect(getInput("Track color").value).toBe("#FF4D00");
  });

  it("returns to the accepted color when a picker mutation is rejected", () => {
    const onCommit = vi.fn<(color: string) => DraftCommitResult>(() => ({
      ok: false,
      code: "INVALID_TRACK",
      error: "Core rejected this color.",
    }));
    mount(<ColorField label="Track color" value="#FF0000" onCommit={onCommit} />);
    click(getButton("Open Track color color picker"));

    const hue = getPickerSlider("Hue");
    keyDown(hue, "ArrowRight");
    keyUp(hue, "ArrowRight");

    expect(onCommit).toHaveBeenCalledWith("#FF4D00");
    expect(getInput("Track color").value).toBe("#FF0000");
    expect(document.body.textContent).toContain("Core rejected this color.");
    expect(getPickerSlider("Hue").getAttribute("aria-valuenow")).toBe("0");
  });

  it("synchronizes an open picker after an external update", () => {
    const onCommit = vi.fn<(color: string) => DraftCommitResult>(() => ({ ok: true }));
    mount(<ColorField label="Track color" value="#FF0000" onCommit={onCommit} />);
    click(getButton("Open Track color color picker"));

    rerender(<ColorField label="Track color" value="#00FF00" onCommit={onCommit} />);

    expect(getInput("Track color").value).toBe("#00FF00");
    expect(getPickerSlider("Hue").getAttribute("aria-valuenow")).toBe("120");
  });

  it("closes and blocks picker interaction when disabled while open", () => {
    vi.useFakeTimers();
    const onCommit = vi.fn<(color: string) => DraftCommitResult>(() => ({ ok: true }));
    const renderField = (disabled: boolean) => (
      <ColorField disabled={disabled} label="Track color" value="#FF0000" onCommit={onCommit} />
    );
    mount(renderField(false));
    click(getButton("Open Track color color picker"));

    rerender(renderField(true));
    act(() => {
      vi.runAllTimers();
    });

    expect(onCommit).not.toHaveBeenCalled();
    expect(getButton("Open Track color color picker").disabled).toBe(true);
    expect(
      document.body.querySelector('[role="group"][aria-label="Track color color picker"]'),
    ).toBeNull();
  });
});

function RequiredHarness({
  initialValue,
  onCommit,
}: {
  initialValue: string;
  onCommit: (color: string) => DraftCommitResult;
}) {
  const [value, setValue] = useState(initialValue);
  return (
    <ColorField
      label="Track color"
      value={value}
      onCommit={(color) => {
        const result = onCommit(color);
        if (result.ok) setValue(color);
        return result;
      }}
    />
  );
}

function mount(node: React.ReactNode) {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() => root?.render(node));
}

function rerender(node: React.ReactNode) {
  act(() => root?.render(node));
}

function getInput(label: string) {
  const input = Array.from(container!.querySelectorAll("input")).find((candidate) =>
    Array.from(candidate.labels ?? []).some(
      (item) => item.textContent?.replace(/\s*\*$/, "").trim() === label,
    ),
  );
  if (!input) throw new Error(`No input labeled "${label}"`);
  return input;
}

function getButton(name: string) {
  const element = Array.from(document.body.querySelectorAll("button")).find(
    (item) => (item.getAttribute("aria-label") ?? item.textContent) === name,
  );
  if (!element) throw new Error(`No button named "${name}"`);
  return element;
}

function typeInto(input: HTMLInputElement, value: string) {
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

function getPicker() {
  const picker = document.body.querySelector<HTMLElement>(
    '[role="group"][aria-label="Track color color picker"]',
  );
  if (!picker) throw new Error("Could not find the color picker");
  return picker;
}

function getPickerSlider(label: "Hue" | "Color") {
  const slider = getPicker().querySelector<HTMLElement>(`[role="slider"][aria-label="${label}"]`);
  if (!slider) throw new Error(`Could not find picker slider ${label}`);
  return slider;
}

function blur(input: HTMLInputElement) {
  act(() => {
    input.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
  });
}

function click(element: HTMLElement) {
  act(() => element.click());
}

function keyDown(element: HTMLElement, key: string) {
  dispatchKeyboardEvent(element, "keydown", key);
}

function keyUp(element: HTMLElement, key: string) {
  dispatchKeyboardEvent(element, "keyup", key);
}

function dispatchKeyboardEvent(element: HTMLElement, type: "keydown" | "keyup", key: string) {
  const event = new KeyboardEvent(type, { bubbles: true, key });
  const keyCode = { ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40 }[key] ?? 0;
  Object.defineProperty(event, "keyCode", { value: keyCode });
  Object.defineProperty(event, "which", { value: keyCode });
  act(() => {
    element.dispatchEvent(event);
  });
}
