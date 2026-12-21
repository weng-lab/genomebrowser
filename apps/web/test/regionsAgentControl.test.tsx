// @vitest-environment jsdom

// Import first: it mocks the Next.js router before the app's modules load.
import { route, stubLayout, WorkspaceApp } from "./workspaceApp";
import { renderWithProbe, type Probe } from "@weng-lab/render-probe";
import { act, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createStores } from "../features/browser/assemblies";
import { snapshot } from "../features/sessions/storeSnapshot";
import { ActionMenu, MenuAction } from "../shared/ui/ActionMenu";
import { ConfirmDialog } from "../shared/ui/ConfirmDialog";
import { ModalDialog, useDialogBusy } from "../shared/ui/ModalDialog";
import {
  OverlayDismissalBoundary,
  useOverlayDismissed,
} from "../shared/ui/OverlayDismissalBoundary";
import { SelectField } from "../shared/ui/SelectField";
import { installSessionServer, type SessionServer } from "./sessionServer";

// EventSource and fetch are the external boundaries. The session, remote control, and UI are real.
class Stream extends EventTarget {
  static opened: Stream[] = [];
  onerror: (() => void) | null = null;
  onopen: (() => void) | null = null;
  readonly url: string;
  constructor(url: string) {
    super();
    this.url = new URL(url, "http://localhost").pathname;
    if (this.url.endsWith("/commands")) Stream.opened.push(this);
  }
  close() {}
  send(command: object) {
    this.dispatchEvent(new MessageEvent("command", { data: JSON.stringify(command) }));
  }
}

const start = { chromosome: "chr11", start: 5_225_000, end: 5_305_000 };
const sox2 = { chromosome: "chr3", start: 181_711_925, end: 181_714_436 };

let server: SessionServer;
let probe: Probe | undefined;
let alpha: string;
let commandSeq = 0;

const heading = () => document.querySelector("h1")?.textContent;
const lockedParts = () => document.querySelectorAll('[inert][aria-busy="true"]').length;
const buttonWithText = (root: ParentNode, label: string) =>
  [...root.querySelectorAll<HTMLButtonElement>("button")].find(
    (button) => button.textContent?.trim() === label,
  );
const menuItemWithText = (label: string) =>
  [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(
    (item) => item.textContent?.trim() === label,
  );
const visibleDialogs = () =>
  [...document.querySelectorAll<HTMLElement>('[role="dialog"]')].filter(
    (dialog) => dialog.closest('[aria-hidden="true"]') === null,
  );
const visibleMenus = () =>
  [...document.querySelectorAll<HTMLElement>('[role="menu"]')].filter(
    (menu) => menu.closest('[aria-hidden="true"]') === null,
  );

function nextCommandId() {
  commandSeq += 1;
  return `0b6f0bd5-9a77-4a43-9d21-${String(commandSeq).padStart(12, "0")}`;
}

function control(name: string, params: object = {}) {
  return act(async () =>
    Stream.opened
      .at(-1)!
      .send({ commandId: nextCommandId(), name, expiresAt: Date.now() + 5000, params }),
  );
}

async function takeControl() {
  await control("take_control");
  await vi.waitFor(() => {
    if (lockedParts() === 0) throw new Error("Control lock did not activate");
  });
}

async function releaseControl() {
  await control("release_control");
  await vi.waitFor(() => {
    if (lockedParts() !== 0) throw new Error("Control lock did not release");
  });
}

async function click(element: Element | null | undefined) {
  if (!element) throw new Error("Element to click was not found");
  await act(async () => (element as HTMLElement).click());
}

async function type(input: HTMLInputElement, value: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

function makeSeededSnapshot() {
  const defaults = snapshot(createStores("hg38")!);
  return {
    ...defaults,
    browser: {
      ...defaults.browser,
      region: start,
      highlights: [
        {
          id: "r1",
          name: "HS2 enhancer",
          region: start,
          color: "#1976d2",
          type: "filled" as const,
        },
        {
          id: "r2",
          name: "HBB promoter",
          region: start,
          color: "#d32f2f",
          type: "filled" as const,
        },
        { id: "r3", name: "LCR element", region: start, color: "#2e7d32", type: "filled" as const },
      ],
    },
    regionGroups: [
      { id: "g1", name: "Globin locus", color: "#1976d2", collapsed: false, regionIds: ["r1"] },
      { id: "g2", name: "Enhancers", color: "#2e7d32", collapsed: false, regionIds: [] },
    ],
  };
}

describe("RegionsPanel under agent control", () => {
  beforeEach(async () => {
    Stream.opened = [];
    vi.stubGlobal("EventSource", Stream);
    server = installSessionServer();
    stubLayout();
    alpha = server.add("Alpha", makeSeededSnapshot());
    server.add("Beta", snapshot(createStores("hg38")!));
    server.remoteControl.set("user_alice", true);
    server.screenGraphql.mockImplementation(async (_url, init) => {
      const { variables } = JSON.parse(init.body as string);
      const prefix = String(variables.name_prefix).toUpperCase();
      const gene = [
        { id: "ENSG00000181449", name: "SOX2", description: "SRY-box 2", coordinates: sox2 },
      ].filter((each) => each.name.startsWith(prefix));
      return Response.json({ data: { gene } });
    });
    route.reset(`/browser/${alpha}`);
    probe = await renderWithProbe(<WorkspaceApp />);
    await vi.waitFor(() => {
      if (heading() !== "Alpha") throw new Error("Alpha is not open yet");
    });
    await vi.waitFor(() => {
      if (Stream.opened.length !== 1) throw new Error("Command stream did not open");
    });
  });

  afterEach(() => {
    probe?.unmount();
    probe = undefined;
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("preserves scroll position and half-filled forms across take and release, but resets on session switch", async () => {
    const list = document.querySelector<HTMLElement>('[aria-label="Saved regions"]')!;
    const scrollBox = list.parentElement!.parentElement!;
    scrollBox.scrollTop = 140;

    // Half-fill AddRegionForm (name + coordinates/gene search text).
    await click(document.querySelector('button[aria-label="Add region"]'));
    const addForm = () => document.querySelector<HTMLFormElement>('form[aria-label="Add region"]');
    const regionNameInput = () =>
      addForm()!.querySelector<HTMLInputElement>('input[placeholder^="Region"]') ??
      addForm()!.querySelector<HTMLInputElement>("input")!;
    await type(regionNameInput(), "Draft enhancer");
    await click(buttonWithText(addForm()!, "Add by coordinates or gene"));
    const searchInput = () =>
      addForm()!.querySelector<HTMLInputElement>(
        'fieldset[aria-label="Coordinates or gene"] input',
      )!;
    await type(searchInput(), "chr11:5,230,000-5,240,000");

    await takeControl();
    expect(scrollBox.scrollTop).toBe(140);
    expect(addForm()).not.toBeNull();
    expect(regionNameInput().value).toBe("Draft enhancer");
    expect(searchInput().value).toBe("chr11:5,230,000-5,240,000");

    await releaseControl();
    expect(scrollBox.scrollTop).toBe(140);
    expect(addForm()).not.toBeNull();
    expect(regionNameInput().value).toBe("Draft enhancer");
    expect(searchInput().value).toBe("chr11:5,230,000-5,240,000");

    // Half-fill NewGroupForm (name + color + checked region + apply color).
    await click(document.querySelector('button[aria-label="Add group"]'));
    const groupForm = () => document.querySelector<HTMLFormElement>('form[aria-label="New group"]');
    const groupNameInput = () =>
      groupForm()!.querySelector<HTMLInputElement>('input[aria-label="Group name"]')!;
    await type(groupNameInput(), "Draft group");
    await click(groupForm()!.querySelector('[aria-label="Group color"] [aria-label="Red"]'));
    const checkboxes = () => [
      ...groupForm()!.querySelectorAll<HTMLInputElement>('input[type="checkbox"]'),
    ];
    await click(checkboxes()[0]);
    await click(checkboxes().at(-1));
    expect(checkboxes()[0].checked).toBe(true);
    expect(checkboxes().at(-1)!.checked).toBe(true);

    await takeControl();
    expect(scrollBox.scrollTop).toBe(140);
    expect(groupForm()).not.toBeNull();
    expect(groupNameInput().value).toBe("Draft group");
    expect(
      groupForm()!
        .querySelector('[aria-label="Group color"] [aria-label="Red"]')
        ?.getAttribute("aria-checked"),
    ).toBe("true");
    expect(checkboxes()[0].checked).toBe(true);
    expect(checkboxes().at(-1)!.checked).toBe(true);

    await releaseControl();
    expect(scrollBox.scrollTop).toBe(140);
    expect(groupForm()).not.toBeNull();
    expect(groupNameInput().value).toBe("Draft group");
    expect(checkboxes()[0].checked).toBe(true);
    expect(checkboxes().at(-1)!.checked).toBe(true);

    // Switching sessions still remounts RegionsPanel via key={id}, resetting the open form.
    await click(document.querySelector('button[aria-label="Session menu"]'));
    const betaLink = await vi.waitFor(() => {
      const found = [...document.querySelectorAll<HTMLAnchorElement>("a")].find(
        (anchor) =>
          anchor.textContent === "Beta" ||
          anchor.querySelector(".MuiListItemText-primary")?.textContent === "Beta",
      );
      expect(found).toBeDefined();
      return found!;
    });
    await click(betaLink);
    await vi.waitFor(() => expect(heading()).toBe("Beta"));
    await click(document.querySelector('nav[aria-label="Workspace"] button[aria-label="Browser"]'));
    expect(groupForm()).toBeNull();
  });

  it("closes DeleteAllButton and RegionGroup popovers and dialogs on take and keeps them closed on release", async () => {
    // 1. DeleteAllButton ConfirmDialog
    await click(buttonWithText(document, "Delete all regions"));
    expect(visibleDialogs()).toHaveLength(1);
    expect(visibleDialogs()[0].textContent).toContain("Delete all regions?");

    await takeControl();
    await vi.waitFor(() => expect(document.querySelectorAll('[role="dialog"]')).toHaveLength(0));
    await releaseControl();
    expect(document.querySelectorAll('[role="dialog"]')).toHaveLength(0);

    // 2. RegionGroup ActionsPopover
    await click(document.querySelector('button[aria-label="Actions for group Globin locus"]'));
    expect(
      document.querySelector('[role="dialog"][aria-label="Actions for group Globin locus"]'),
    ).not.toBeNull();

    await takeControl();
    await vi.waitFor(() =>
      expect(
        document.querySelector('[role="dialog"][aria-label="Actions for group Globin locus"]'),
      ).toBeNull(),
    );
    await releaseControl();
    expect(
      document.querySelector('[role="dialog"][aria-label="Actions for group Globin locus"]'),
    ).toBeNull();

    // 3. RegionGroup ConfirmDialog ("Delete group and regions")
    await click(document.querySelector('button[aria-label="Actions for group Globin locus"]'));
    await click(menuItemWithText("Delete group and regions"));
    expect(visibleDialogs()).toHaveLength(1);
    expect(visibleDialogs()[0].textContent).toContain("Delete “Globin locus”?");

    await takeControl();
    await vi.waitFor(() => expect(document.querySelectorAll('[role="dialog"]')).toHaveLength(0));
    await releaseControl();
    expect(document.querySelectorAll('[role="dialog"]')).toHaveLength(0);
  });

  it("closes RegionMenu popover and nested Move to group submenu simultaneously on take and keeps them closed on release", async () => {
    // 4. RegionMenu ActionsPopover
    await click(document.querySelector('button[aria-label="Actions for region HS2 enhancer"]'));
    expect(
      document.querySelector('[role="dialog"][aria-label="Actions for region HS2 enhancer"]'),
    ).not.toBeNull();

    await takeControl();
    await vi.waitFor(() =>
      expect(
        document.querySelector('[role="dialog"][aria-label="Actions for region HS2 enhancer"]'),
      ).toBeNull(),
    );
    await releaseControl();
    expect(
      document.querySelector('[role="dialog"][aria-label="Actions for region HS2 enhancer"]'),
    ).toBeNull();

    // 5. RegionMenu nested "Move to group" MenuSurface
    await click(document.querySelector('button[aria-label="Actions for region HS2 enhancer"]'));
    await click(menuItemWithText("Move to group"));
    expect(
      document.querySelector('[role="dialog"][aria-label="Actions for region HS2 enhancer"]'),
    ).not.toBeNull();
    expect(visibleMenus()).toHaveLength(1);
    expect(document.querySelector('[role="menu"][aria-label="Move to group"]')).not.toBeNull();

    await takeControl();
    await vi.waitFor(() => {
      expect(document.querySelector('[role="menu"][aria-label="Move to group"]')).toBeNull();
      expect(
        document.querySelector('[role="dialog"][aria-label="Actions for region HS2 enhancer"]'),
      ).toBeNull();
    });
    await releaseControl();
    expect(document.querySelector('[role="menu"][aria-label="Move to group"]')).toBeNull();
    expect(
      document.querySelector('[role="dialog"][aria-label="Actions for region HS2 enhancer"]'),
    ).toBeNull();
  });

  it("closes SwatchPicker custom color popover and Autocomplete gene dropdown while keeping form drafts intact", async () => {
    // 6. NewGroupForm SwatchPicker -> ColorPickerPopover
    await click(document.querySelector('button[aria-label="Add group"]'));
    const groupForm = () => document.querySelector<HTMLFormElement>('form[aria-label="New group"]');
    const groupNameInput = groupForm()!.querySelector<HTMLInputElement>(
      'input[aria-label="Group name"]',
    )!;
    await type(groupNameInput, "Custom color draft");
    await click(groupForm()!.querySelector('button[aria-label^="Custom color"]'));
    expect(document.querySelector('form[aria-label="Custom color"]')).not.toBeNull();

    await takeControl();
    await vi.waitFor(() =>
      expect(document.querySelector('form[aria-label="Custom color"]')).toBeNull(),
    );
    expect(groupForm()).not.toBeNull();
    expect(groupNameInput.value).toBe("Custom color draft");

    await releaseControl();
    expect(document.querySelector('form[aria-label="Custom color"]')).toBeNull();
    expect(groupNameInput.value).toBe("Custom color draft");

    // 7. AddRegionForm RegionSearchFields Autocomplete gene dropdown
    await click(document.querySelector('button[aria-label="Add region"]'));
    const addForm = () => document.querySelector<HTMLFormElement>('form[aria-label="Add region"]');
    await click(buttonWithText(addForm()!, "Add by coordinates or gene"));
    const searchInput = addForm()!.querySelector<HTMLInputElement>(
      'fieldset[aria-label="Coordinates or gene"] input',
    )!;
    await type(searchInput, "sox");
    await vi.waitFor(() =>
      expect(
        [...document.querySelectorAll('[role="option"]')].some((option) =>
          option.textContent?.includes("SOX2"),
        ),
      ).toBe(true),
    );

    await takeControl();
    await vi.waitFor(() => expect(document.querySelectorAll('[role="option"]')).toHaveLength(0));
    expect(addForm()).not.toBeNull();
    expect(searchInput.value).toBe("sox");

    await releaseControl();
    expect(document.querySelectorAll('[role="option"]')).toHaveLength(0);
    expect(searchInput.value).toBe("sox");
  });

  it("avoids restoring focus into the inert panel on take, while still restoring focus on normal Escape/Cancel", async () => {
    const deleteAllButton = buttonWithText(document, "Delete all regions")!;

    // Normal close restores focus to the opener button.
    await act(async () => deleteAllButton.focus());
    await click(deleteAllButton);
    expect(visibleDialogs()).toHaveLength(1);
    await click(buttonWithText(visibleDialogs()[0], "Cancel"));
    await vi.waitFor(() => expect(document.querySelectorAll('[role="dialog"]')).toHaveLength(0));
    expect(document.activeElement).toBe(deleteAllButton);

    // Control-take dismissal sets disableRestoreFocus so focus is not forced back into the inert panel.
    await act(async () => deleteAllButton.focus());
    await click(deleteAllButton);
    expect(visibleDialogs()).toHaveLength(1);
    await takeControl();
    await vi.waitFor(() => expect(document.querySelectorAll('[role="dialog"]')).toHaveLength(0));
    expect(document.activeElement?.closest("[inert]")).toBeNull();
    expect(document.activeElement).not.toBe(deleteAllButton);
  });
});

describe("OverlayDismissalBoundary primitives", () => {
  let localProbe: Probe | undefined;

  afterEach(() => {
    localProbe?.unmount();
    localProbe = undefined;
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

    localProbe = await renderWithProbe(<Harness />);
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

    localProbe = await renderWithProbe(<Harness />);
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

    localProbe = await renderWithProbe(<Harness />);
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
