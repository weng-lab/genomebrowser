// @vitest-environment jsdom

import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it } from "vitest";
import { CollectionNameDialog } from "../../features/collections/components/CollectionNameDialog";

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
});

/** A rename whose save the test settles, resolving whether it saved. */
function heldSave() {
  let settle!: (saved: boolean) => void;
  const onConfirm = () =>
    new Promise<boolean>((resolve) => {
      settle = resolve;
    });
  return { onConfirm, settle: (saved: boolean) => settle(saved) };
}

function Rename({ onConfirm }: { onConfirm: (name: string) => Promise<boolean> }) {
  const [open, setOpen] = useState(true);
  return (
    <CollectionNameDialog
      open={open}
      title="Rename collection"
      text="Give the collection a new name."
      defaultName="Liver"
      confirmLabel="Rename"
      onConfirm={onConfirm}
      onClose={() => setOpen(false)}
    />
  );
}

const dialog = () => document.querySelector('[role="dialog"]');
const button = (text: string) =>
  [...document.querySelectorAll("button")].find((element) => element.textContent === text);

/** Every way of dismissing the dialog but submitting, then longer than its fade-out takes. */
async function tryToDismiss() {
  await act(async () => {
    button("Cancel")!.click();
    dialog()!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    const backdrop = document.querySelector(".MuiDialog-container")!;
    backdrop.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    backdrop.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await new Promise((resolve) => {
      setTimeout(resolve, 300);
    });
  });
}

it("stays open until its save settles, since a sent save can't be called back", async () => {
  const save = heldSave();
  await act(async () => root!.render(<Rename onConfirm={save.onConfirm} />));
  await act(async () => button("Rename")!.click());

  expect(button("Cancel")).toHaveProperty("disabled", true);
  await tryToDismiss();
  expect(dialog()).not.toBeNull();

  await act(async () => save.settle(true));
  await act(async () => {
    await new Promise((resolve) => {
      setTimeout(resolve, 300);
    });
  });
  expect(dialog()).toBeNull();
});

it("closes again once a save fails", async () => {
  const save = heldSave();
  await act(async () => root!.render(<Rename onConfirm={save.onConfirm} />));
  await act(async () => button("Rename")!.click());
  await act(async () => save.settle(false));

  expect(dialog()).not.toBeNull();
  await act(async () => {
    dialog()!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await new Promise((resolve) => {
      setTimeout(resolve, 300);
    });
  });
  expect(dialog()).toBeNull();
});
