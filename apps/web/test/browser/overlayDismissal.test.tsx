// @vitest-environment jsdom

import { mountView, type MountedView } from "@weng-lab/render-probe/mount";
import { act, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ActionMenu, MenuAction } from "../../shared/ui/ActionMenu";
import { ConfirmDialog } from "../../shared/ui/ConfirmDialog";
import { ModalDialog, useDialogBusy } from "../../shared/ui/ModalDialog";
import {
  OverlayDismissalBoundary,
  useOverlayDismissed,
} from "../../shared/ui/OverlayDismissalBoundary";
import { SelectField } from "../../shared/ui/SelectField";

const buttonWithText = (root: ParentNode, label: string) =>
  [...root.querySelectorAll<HTMLButtonElement>("button")].find(
    (button) => button.textContent?.trim() === label,
  );
const visibleDialogs = () =>
  [...document.querySelectorAll<HTMLElement>('[role="dialog"]')].filter(
    (dialog) => dialog.closest('[aria-hidden="true"]') === null,
  );
const visibleMenus = () =>
  [...document.querySelectorAll<HTMLElement>('[role="menu"]')].filter(
    (menu) => menu.closest('[aria-hidden="true"]') === null,
  );

async function click(element: Element | null | undefined) {
  if (!element) throw new Error("Element to click was not found");
  await act(async () => (element as HTMLElement).click());
}

describe("OverlayDismissalBoundary primitives", () => {
  let mountedView: MountedView | undefined;

  afterEach(() => {
    mountedView?.unmount();
    mountedView = undefined;
  });

  it("blocks ConfirmDialog action clicks while dismissed during exit transition", async () => {
    const onConfirm = vi.fn<() => void>();
    const onAlternative = vi.fn<() => void>();
    const onSecondary = vi.fn<() => void>();
    let setDismiss!: (next: boolean) => void;

    function Harness() {
      const [dismiss, updateDismiss] = useState(false);
      const [open, setOpen] = useState(true);
      setDismiss = updateDismiss;
      return (
        <OverlayDismissalBoundary dismiss={dismiss}>
          <ConfirmDialog
            open={open}
            title="Delete items?"
            text="Items will be deleted."
            confirmLabel="Delete"
            alternative={{ label: "Delete others", onConfirm: onAlternative }}
            secondaryAction={{ label: "Retry", onClick: onSecondary }}
            onConfirm={onConfirm}
            onClose={() => setOpen(false)}
          />
        </OverlayDismissalBoundary>
      );
    }

    mountedView = await mountView(<Harness />);
    const dialog = document.querySelector<HTMLElement>('[role="dialog"]')!;
    const confirmButton = buttonWithText(dialog, "Delete")!;
    const altButton = buttonWithText(dialog, "Delete others")!;
    const secondaryButton = buttonWithText(dialog, "Retry")!;

    // Trigger dismissal: paper becomes inert and buttons stay in DOM during fade-out,
    // so synthetic/jsdom clicks must be ignored by the dismissed guard.
    await act(async () => setDismiss(true));
    expect(dialog.hasAttribute("inert")).toBe(true);
    await click(confirmButton);
    await click(altButton);
    await click(secondaryButton);

    expect(onConfirm).not.toHaveBeenCalled();
    expect(onAlternative).not.toHaveBeenCalled();
    expect(onSecondary).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(document.querySelectorAll('[role="dialog"]')).toHaveLength(0));
  });

  it("keeps a busy ModalDialog open until no longer busy, then dismisses if still locked", async () => {
    let setDismiss!: (next: boolean) => void;
    let setBusy!: (next: boolean) => void;
    const onClose = vi.fn<() => void>();

    function BusyBody({ busy }: { busy: boolean }) {
      useDialogBusy(busy);
      return <div>Saving changes…</div>;
    }

    function Harness() {
      const [dismiss, updateDismiss] = useState(false);
      const [busy, updateBusy] = useState(true);
      const [open, setOpen] = useState(true);
      setDismiss = updateDismiss;
      setBusy = updateBusy;
      return (
        <OverlayDismissalBoundary dismiss={dismiss}>
          <ModalDialog
            open={open}
            onClose={() => {
              onClose();
              setOpen(false);
            }}
            title="Save tracks"
          >
            <BusyBody busy={busy} />
          </ModalDialog>
        </OverlayDismissalBoundary>
      );
    }

    mountedView = await mountView(<Harness />);
    expect(visibleDialogs()).toHaveLength(1);

    // Dismissal arrives while busy: dialog stays open and non-inert.
    await act(async () => setDismiss(true));
    expect(onClose).not.toHaveBeenCalled();
    expect(visibleDialogs()).toHaveLength(1);
    expect(visibleDialogs()[0].hasAttribute("inert")).toBe(false);

    // Once the save settles while still dismissed, the dialog closes cleanly.
    await act(async () => setBusy(false));
    expect(onClose).toHaveBeenCalledTimes(1);
    await vi.waitFor(() => expect(document.querySelectorAll('[role="dialog"]')).toHaveLength(0));
  });

  it("combines nested boundaries with OR and dismisses ActionMenu and SelectField", async () => {
    let setOuter!: (next: boolean) => void;
    let observedDismissed = false;

    function Observer() {
      observedDismissed = useOverlayDismissed();
      return null;
    }

    function Harness() {
      const [outer, updateOuter] = useState(false);
      const [assembly, setAssembly] = useState("hg38");
      setOuter = updateOuter;
      return (
        <OverlayDismissalBoundary dismiss={outer}>
          <OverlayDismissalBoundary dismiss={false}>
            <Observer />
            <ActionMenu label="Sample actions">
              <MenuAction label="Duplicate" onClick={vi.fn<() => void>()} />
            </ActionMenu>
            <SelectField
              label="Assembly"
              value={assembly}
              options={[
                { value: "hg38", label: "hg38" },
                { value: "mm10", label: "mm10" },
              ]}
              onChange={setAssembly}
            />
          </OverlayDismissalBoundary>
        </OverlayDismissalBoundary>
      );
    }

    mountedView = await mountView(<Harness />);
    expect(observedDismissed).toBe(false);

    // Open ActionMenu, dismiss via outer boundary (inner is false -> OR keeps it dismissed).
    await click(document.querySelector('button[aria-label="Sample actions"]'));
    expect(visibleMenus()).toHaveLength(1);
    await act(async () => setOuter(true));
    expect(observedDismissed).toBe(true);
    await vi.waitFor(() => expect(document.querySelectorAll('[role="menu"]')).toHaveLength(0));

    // Releasing outer boundary keeps ActionMenu closed.
    await act(async () => setOuter(false));
    expect(observedDismissed).toBe(false);
    expect(document.querySelectorAll('[role="menu"]')).toHaveLength(0);

    // Open SelectField menu, dismiss via outer boundary, verify it closes and stays closed.
    const selectTrigger = document.querySelector<HTMLElement>('[role="combobox"]')!;
    await act(async () => {
      selectTrigger.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    });
    expect(document.querySelector('[role="listbox"]')).not.toBeNull();

    await act(async () => setOuter(true));
    await vi.waitFor(() => expect(document.querySelector('[role="listbox"]')).toBeNull());
    await act(async () => setOuter(false));
    expect(document.querySelector('[role="listbox"]')).toBeNull();
  });
});
