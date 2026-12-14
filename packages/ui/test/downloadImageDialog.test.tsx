// @vitest-environment jsdom

import { createBrowserStore } from "@weng-lab/genomebrowser";
import type { BrowserStoreInstance } from "@weng-lab/genomebrowser";
import { act, useRef, useState } from "react";
import type { ReactElement } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DownloadImageDialog, DownloadImageForm, ManagementControls } from "../src/lib";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

const hook = vi.hoisted(() => ({
  download: vi.fn<(format: string, options?: { scale?: number }) => Promise<boolean>>(),
  error: null as string | null,
}));

// The export itself is covered in core; these tests cover the control around it.
vi.mock("@weng-lab/genomebrowser", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@weng-lab/genomebrowser")>()),
  useBrowserDownload: () => ({
    download: hook.download,
    isDownloading: false,
    error: hook.error,
    defaultFilename: "genome-browser_chr1_101-200",
  }),
}));

const defaults = { includeTitles: true, includeRuler: true, filename: "" };

let container: HTMLDivElement | undefined;
let root: Root | undefined;

beforeEach(() => {
  hook.download.mockReset();
  hook.download.mockResolvedValue(true);
  hook.error = null;
});

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  container = undefined;
  root = undefined;
});

describe("DownloadImageDialog opened from the Manage group", () => {
  it("opens named download options and downloads SVG by default, then closes", async () => {
    const browserStore = mountControls();
    expect(browserStore).toBeDefined();
    const trigger = getButton("Download image");
    expect(dialog()).toBeNull();

    act(() => trigger.click());
    expect(dialog()?.textContent).toContain("Download image");
    expect(getRadio("SVG").checked).toBe(true);
    expect(dialog()?.textContent).not.toContain("Resolution");

    await clickAndSettle("Download SVG");
    expect(hook.download).toHaveBeenCalledWith("svg", defaults);
    await settle();
    expect(dialog()).toBeNull();
  });

  it("keeps Cancel and Download in the dialog's actions, below the scrolling content", () => {
    mountControls();
    act(() => getButton("Download image").click());
    const actions = dialog()?.querySelector(".MuiDialogActions-root");
    expect([...actions!.querySelectorAll("button")].map((button) => button.textContent)).toEqual([
      "Cancel",
      "Download SVG",
    ]);
    expect(dialog()?.querySelector(".MuiDialogContent-root button")).toBeNull();
  });

  it("offers PNG resolutions and passes the chosen scale", async () => {
    mountControls();
    act(() => getButton("Download image").click());
    act(() => getRadio("PNG").click());
    expect(dialog()?.textContent).toContain("Resolution");
    expect(getRadio("2×").checked).toBe(true);
    act(() => getRadio("3×").click());

    await clickAndSettle("Download PNG");
    expect(hook.download).toHaveBeenCalledWith("png", { ...defaults, scale: 3 });
  });

  it("keeps the dialog open after a failure and keeps choices when reopened", async () => {
    hook.download.mockResolvedValue(false);
    hook.error = "The image is too large for PNG.";
    mountControls();
    act(() => getButton("Download image").click());
    act(() => getRadio("PNG").click());

    await clickAndSettle("Download PNG");
    expect(dialog()).not.toBeNull();
    expect(dialog()?.querySelector('[role="alert"]')?.textContent).toContain("too large for PNG");

    act(() => getButton("Cancel").click());
    await settle();
    act(() => getButton("Download image").click());
    expect(getRadio("PNG").checked).toBe(true);
  });

  it("passes the chosen contents and keeps them when reopened", async () => {
    mountControls();
    act(() => getButton("Download image").click());
    expect(getInput("checkbox", "Track titles").checked).toBe(true);
    expect(getInput("checkbox", "Ruler").checked).toBe(true);
    expect(dialog()?.textContent).not.toContain("Margin");
    act(() => getInput("checkbox", "Track titles").click());
    act(() => getInput("checkbox", "Ruler").click());

    await clickAndSettle("Download SVG");
    expect(hook.download).toHaveBeenCalledWith("svg", {
      ...defaults,
      includeTitles: false,
      includeRuler: false,
    });
    act(() => getButton("Download image").click());
    expect(getInput("checkbox", "Track titles").checked).toBe(false);
    expect(getInput("checkbox", "Ruler").checked).toBe(false);
  });

  it("shows the default file name and passes a typed one for this download only", async () => {
    mountControls();
    act(() => getButton("Download image").click());
    const field = getFilenameField();
    expect(field.placeholder).toBe("genome-browser_chr1_101-200");
    expect(field.value).toBe("");
    expect(field.parentElement?.textContent).toContain(".svg");
    act(() => getRadio("PNG").click());
    expect(getFilenameField().parentElement?.textContent).toContain(".png");
    act(() => getRadio("SVG").click());

    typeInto(getFilenameField(), "Figure 1");
    await clickAndSettle("Download SVG");
    expect(hook.download).toHaveBeenCalledWith("svg", { ...defaults, filename: "Figure 1" });
    await settle();
    act(() => getButton("Download image").click());
    expect(getFilenameField().value).toBe("");
  });

  it("waits for tracks to finish loading", () => {
    const browserStore = mountControls();
    act(() => browserStore.setState({ isLoading: true }));
    act(() => getButton("Download image").click());
    expect(getButton("Download SVG").getAttribute("aria-disabled")).toBe("true");
    expect(dialog()?.textContent).toContain("Waiting for tracks to finish loading");
    act(() => getButton("Download SVG").click());
    expect(hook.download).not.toHaveBeenCalled();
    act(() => browserStore.setState({ isLoading: false }));
    expect(getButton("Download SVG").getAttribute("aria-disabled")).toBe("false");
  });

  it("does not start a download when closed before preparation begins", async () => {
    mountControls();
    act(() => getButton("Download image").click());
    act(() => getButton("Download SVG").click());
    expect(dialog()?.textContent).toContain("Preparing image");
    act(() => getButton("Close download image").click());
    await settle();
    expect(hook.download).not.toHaveBeenCalled();
  });
});

describe("DownloadImageForm in a host's own panel", () => {
  it("abandons a download that has not started when the host removes the form", async () => {
    mount(<PanelHost browserStore={createTestBrowserStore()} />);

    act(() => getButton("Download SVG").click());
    expect(container?.textContent).toContain("Preparing image");
    act(() => getButton("Close panel").click());
    await settle();
    expect(hook.download).not.toHaveBeenCalled();
  });

  it("confirms a download and clears the typed name for the next one", async () => {
    mount(<PanelHost browserStore={createTestBrowserStore()} />);

    typeInto(getFilenameField(), "figure-1");
    await clickAndSettle("Download SVG");
    expect(hook.download).toHaveBeenLastCalledWith("svg", { ...defaults, filename: "figure-1" });
    expect(container?.textContent).toContain("Downloaded SVG image.");
    expect(getFilenameField().value).toBe("");

    act(() => getRadio("PNG").click());
    await clickAndSettle("Download PNG");
    expect(hook.download).toHaveBeenLastCalledWith("png", { ...defaults, scale: 2 });
    expect(container?.textContent).toContain("Downloaded PNG image.");
  });

  it("stops confirming a download once the format, name, or region changes", async () => {
    const browserStore = createTestBrowserStore();
    mount(<PanelHost browserStore={browserStore} />);

    await clickAndSettle("Download SVG");
    expect(container?.textContent).toContain("Downloaded SVG image.");
    act(() => getRadio("PNG").click());
    expect(container?.textContent).not.toContain("Downloaded");

    await clickAndSettle("Download PNG");
    expect(container?.textContent).toContain("Downloaded PNG image.");
    typeInto(getFilenameField(), "figure-2");
    expect(container?.textContent).not.toContain("Downloaded");

    await clickAndSettle("Download PNG");
    expect(container?.textContent).toContain("Downloaded PNG image.");
    act(() => {
      browserStore.getState().setRegion({ chromosome: "chr1", start: 300, end: 400 });
    });
    expect(container?.textContent).not.toContain("Downloaded");
  });

  it("does not confirm a download when the region changes before it finishes", async () => {
    const browserStore = createTestBrowserStore();
    hook.download.mockImplementation(async () => {
      browserStore.getState().setRegion({ chromosome: "chr1", start: 300, end: 400 });
      return true;
    });
    mount(<PanelHost browserStore={browserStore} />);

    typeInto(getFilenameField(), "figure-1");
    await clickAndSettle("Download SVG");
    expect(hook.download).toHaveBeenCalledOnce();
    expect(container?.textContent).not.toContain("Downloaded");
    expect(getFilenameField().value).toBe("");
  });

  it("keeps focus on the download button and announces the result in one status", async () => {
    mount(<PanelHost browserStore={createTestBrowserStore()} />);
    const status = container!.querySelector("output")!;
    expect(status.textContent).toBe("");

    const button = getButton("Download SVG");
    button.focus();
    act(() => button.click());
    expect(button.getAttribute("aria-disabled")).toBe("true");
    expect(document.activeElement).toBe(button);
    expect(container!.querySelector("output")).toBe(status);
    expect(status.textContent).toBe("Preparing image…");

    await settle();
    expect(document.activeElement).toBe(button);
    expect(container!.querySelector("output")).toBe(status);
    expect(status.textContent).toBe("Downloaded SVG image.");
  });

  it("does not confirm a download that fails", async () => {
    hook.download.mockResolvedValue(false);
    mount(<PanelHost browserStore={createTestBrowserStore()} />);

    typeInto(getFilenameField(), "figure-1");
    await clickAndSettle("Download SVG");
    expect(container?.textContent).not.toContain("Downloaded");
    expect(getFilenameField().value).toBe("figure-1");
  });
});

// A host that shows the form in its own panel, as the web app's right panel does.
function PanelHost({ browserStore }: { browserStore: BrowserStoreInstance }) {
  const [open, setOpen] = useState(true);
  const svgRef = useRef<SVGSVGElement>(null);
  return (
    <>
      <button type="button" onClick={() => setOpen(false)}>
        Close panel
      </button>
      {open && <DownloadImageForm browserStore={browserStore} svgRef={svgRef} />}
    </>
  );
}

// Hosts own dialog visibility, as the web app does.
function Host({ browserStore }: { browserStore: BrowserStoreInstance }) {
  const [open, setOpen] = useState(false);
  const svgRef = useRef<SVGSVGElement>(null);
  return (
    <>
      <ManagementControls onDownloadImage={() => setOpen(true)} />
      <DownloadImageDialog
        browserStore={browserStore}
        svgRef={svgRef}
        open={open}
        onClose={() => setOpen(false)}
      />
    </>
  );
}

function createTestBrowserStore(): BrowserStoreInstance {
  return createBrowserStore({
    assembly: { id: "test", chromosomes: { chr1: 1000 } },
    region: { chromosome: "chr1", start: 100, end: 200 },
  });
}

function mount(element: ReactElement) {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() => root?.render(element));
}

function mountControls(): BrowserStoreInstance {
  const browserStore = createTestBrowserStore();
  mount(<Host browserStore={browserStore} />);
  return browserStore;
}

function dialog() {
  return document.body.querySelector('[role="dialog"]');
}

function getButton(name: string) {
  const button = Array.from(document.body.querySelectorAll<HTMLButtonElement>("button")).find(
    (candidate) =>
      candidate.textContent?.trim() === name || candidate.getAttribute("aria-label") === name,
  );
  if (!button) {
    throw new Error(`Could not find button named ${name}`);
  }
  return button;
}

function getInput(type: "radio" | "checkbox", label: string) {
  const input = Array.from(
    document.body.querySelectorAll<HTMLInputElement>(`input[type=${type}]`),
  ).find((candidate) => candidate.closest("label")?.textContent?.startsWith(label));
  if (!input) {
    throw new Error(`Could not find ${type} ${label}`);
  }
  return input;
}

function getFilenameField() {
  const label = Array.from(document.body.querySelectorAll("label")).find(
    (candidate) => candidate.textContent === "File name",
  );
  const field = label && document.getElementById(label.htmlFor);
  if (!(field instanceof HTMLInputElement)) {
    throw new Error("Could not find the file name field");
  }
  return field;
}

function typeInto(input: HTMLInputElement, value: string) {
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  act(() => {
    setValue.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

function getRadio(label: string) {
  return getInput("radio", label);
}

// Let the next paint, the download, and the dialog transition finish.
async function settle() {
  await act(async () => {
    await new Promise((resolve) => {
      setTimeout(resolve, 400);
    });
  });
}

async function clickAndSettle(name: string) {
  act(() => getButton(name).click());
  await settle();
}
