// @vitest-environment jsdom

// Import first: it mocks the Next.js router before the app's modules load.
import { route, stubLayout, WorkspaceApp } from "./workspaceApp";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createStores } from "../features/assemblies/assemblies";
import { snapshot } from "../features/sessions/storeSnapshot";
import { installSessionServer, type SessionServer } from "./sessionServer";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

let root: Root | undefined;
let container: HTMLDivElement | undefined;
let server: SessionServer;
let id: string;

beforeEach(() => {
  server = installSessionServer();
  server.remoteControl.set("user_alice", false);
  id = server.add("Session", snapshot(createStores("hg38")!));
  route.reset(`/browser/${id}`);
  stubLayout();
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  root = undefined;
  container = undefined;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const startingTitles = ["Coordinates", "GENCODE 50 basic", "Human cCREs"];
const dnase = "Aggregate DNase, all ENCODE biosamples";
const signals = [
  dnase,
  "Aggregate ATAC, all ENCODE biosamples",
  "Aggregate H3K4me3, all ENCODE biosamples",
  "Aggregate H3K27ac, all ENCODE biosamples",
  "Aggregate CTCF, all ENCODE biosamples",
];

const savedTitles = () => server.stored.get(id)!.snapshot.tracks.map((track) => track.base.title);
const labeled = (label: string) => document.querySelector<HTMLElement>(`[aria-label="${label}"]`);

async function click(element: Element | null | undefined) {
  expect(element).toBeTruthy();
  await act(async () => (element as HTMLElement).click());
}

it("adds Library tracks to the open session from the Tracks panel, skipping ones it has, and a check takes one out", async () => {
  await act(async () => root!.render(<WorkspaceApp />));
  await vi.waitFor(() => expect(savedTitles()).toEqual(startingTitles));
  await click(document.querySelector('nav[aria-label="Workspace"] button[aria-label="Tracks"]'));
  const group = await vi.waitFor(() => {
    const button = [...document.querySelectorAll<HTMLElement>('[aria-expanded="false"]')].find(
      (element) => element.textContent?.startsWith("ENCODE aggregate signals"),
    );
    expect(button).toBeDefined();
    return button;
  });
  await click(group);

  await click(labeled(`Add ${dnase} to the session`));
  await vi.waitFor(() => expect(savedTitles()).toEqual([...startingTitles, dnase]));
  expect(labeled(`Remove ${dnase} from the session`)).not.toBeNull();

  // The whole collection adds the rest; the session keeps its one copy of DNase.
  await click(labeled("Add ENCODE aggregate signals to the session"));
  await vi.waitFor(() => expect(savedTitles()).toEqual([...startingTitles, ...signals]));
  expect(document.body.textContent).toContain("1 track already there");

  await click(labeled(`Remove ${dnase} from the session`));
  await vi.waitFor(() => expect(savedTitles()).toEqual([...startingTitles, ...signals.slice(1)]));
  expect(labeled(`Add ${dnase} to the session`)).not.toBeNull();
});
