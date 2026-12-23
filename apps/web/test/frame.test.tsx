// @vitest-environment jsdom
import { detectPlatform } from "@tanstack/react-hotkeys";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { formatHotkeyDisplay } from "../shared/ui/hotkeys";
import { setTestPathname } from "./workspaceFixture";
import { Workspace } from "../shared/workspace/Workspace";
import { WorkspacePage } from "../shared/workspace/WorkspacePage";
(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;
let root: Root | undefined;
let container: HTMLDivElement;
afterEach(() => {
  act(() => root?.unmount());
  root = undefined;
  container?.remove();
  vi.useRealTimers();
});
function setup() {
  setTestPathname("/home");
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() =>
    root!.render(
      <Workspace navigation={{ sections: [[{ href: "/home", label: "Home", icon: "H" }]] }}>
        <WorkspacePage
          title="Home"
          subtitle="Overview"
          left={{ title: "Projects", children: <p>Project list</p> }}
          right={[
            {
              id: "assistant",
              title: "Assistant",
              icon: <span />,
              children: <p>Assistant content</p>,
            },
          ]}
        >
          <p>Home content</p>
        </WorkspacePage>
      </Workspace>,
    ),
  );
}
/** The header's right panel toggle, apart from the title row's button for the main tab. */
const rightToggle = () =>
  container.querySelector<HTMLButtonElement>('button[aria-keyshortcuts="Control+Alt+b"]')!;
it("renders native navigation and page-owned title, content, and panels", () => {
  setup();
  expect(container.querySelector('nav a[aria-current="page"]')?.getAttribute("href")).toBe("/home");
  expect(container.querySelector("header h1")?.textContent).toBe("Overview");
  expect(container.querySelector("main")?.textContent).toBe("Home content");
  expect(container.querySelector("#left-panel h2")?.textContent).toBe("Projects");
  // The right panel starts hidden, on the launcher that lists the page's tabs.
  expect(container.querySelector("#right-panel")?.hasAttribute("inert")).toBe(true);
  expect(container.querySelector('#right-panel [role="menuitem"]')?.textContent).toBe("Assistant");
});
it("collapses independently and restores panels through accessible controls", () => {
  setup();
  act(() => rightToggle().click());
  const toggle = container.querySelector<HTMLButtonElement>('button[aria-controls="left-panel"]')!;
  act(() => toggle.click());
  expect(toggle.getAttribute("aria-expanded")).toBe("false");
  expect(container.querySelector("#left-panel")?.hasAttribute("inert")).toBe(true);
  expect(getComputedStyle(container.querySelector("#right-panel")!).width).toBe("360px");
  act(() => toggle.click());
  expect(toggle.getAttribute("aria-expanded")).toBe("true");
});
it("shows the right panel on the launcher from its toggle, and on the main tab from the title row's button", () => {
  setup();
  const button = () => container.querySelector<HTMLButtonElement>("header button[aria-pressed]")!;
  const hidden = () => container.querySelector("#right-panel")?.hasAttribute("inert");
  const selected = () =>
    container.querySelector('#right-panel [role="tab"][aria-selected="true"]')?.textContent;
  expect(button().textContent).toBe("Assistant");
  expect(button().getAttribute("aria-pressed")).toBe("false");
  expect(rightToggle().getAttribute("aria-label")).toBe("Show right panel");

  act(() => rightToggle().click());
  expect(hidden()).toBe(false);
  expect(selected()).toBe("New tab");
  expect(rightToggle().getAttribute("aria-expanded")).toBe("true");
  expect(button().getAttribute("aria-pressed")).toBe("false");

  act(() => button().click());
  expect(selected()).toBe("Assistant");
  expect(container.querySelector('#right-panel [role="tabpanel"]:not([inert])')?.textContent).toBe(
    "Assistant content",
  );
  expect(button().getAttribute("aria-pressed")).toBe("true");

  act(() => rightToggle().click());
  expect(hidden()).toBe(true);
  expect(button().getAttribute("aria-pressed")).toBe("false");
  expect(rightToggle().getAttribute("aria-expanded")).toBe("false");
});

it("renders page-supplied content without side panels and a sidebar footer", () => {
  setup();
  act(() =>
    root!.render(
      <Workspace
        navigation={{
          sections: [[{ href: "/home", label: "Home", icon: "H" }]],
          bottom: [{ href: "/settings", label: "Settings", icon: "S" }],
        }}
        footer={<button>Account</button>}
      >
        <WorkspacePage title="Settings">
          <p>Settings content</p>
        </WorkspacePage>
      </Workspace>,
    ),
  );
  expect(container.querySelector("header h1")?.textContent).toBe("Settings");
  expect(container.querySelector('button[aria-controls="left-panel"]')).toBeNull();
  expect(container.querySelector("#right-panel")).toBeNull();
  expect(container.querySelector("nav")?.lastElementChild?.textContent).toBe("Account");
  expect(
    container.querySelector("nav")?.lastElementChild?.previousElementSibling?.getAttribute("href"),
  ).toBe("/settings");
});

it("selects nested navigation routes only at a path boundary", () => {
  setup();
  const render = (pathname: string) => {
    setTestPathname(pathname);
    act(() =>
      root!.render(
        <Workspace navigation={{ sections: [[{ href: "/browser", label: "Browser", icon: "B" }]] }}>
          <WorkspacePage title="Browser">Content</WorkspacePage>
        </Workspace>,
      ),
    );
  };
  render("/browser/session");
  expect(container.querySelector("nav a")?.getAttribute("aria-current")).toBe("location");
  render("/browserish");
  expect(container.querySelector("nav a")?.hasAttribute("aria-current")).toBe(false);
  render("/browser");
  expect(container.querySelector("nav a")?.getAttribute("aria-current")).toBe("page");
});

it("toggles panels with keyboard shortcuts and ignores input fields", async () => {
  vi.useFakeTimers();
  setup();
  const leftToggle = container.querySelector<HTMLButtonElement>(
    'button[aria-controls="left-panel"]',
  )!;
  expect(leftToggle.getAttribute("aria-keyshortcuts")).toBe("Control+b");
  expect(rightToggle().getAttribute("aria-keyshortcuts")).toBe("Control+Alt+b");
  const expectedRightShortcut = formatHotkeyDisplay("Control+Alt+B", {
    platform: detectPlatform(),
  });
  act(() => {
    rightToggle().dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
  });
  await act(async () => {
    await vi.advanceTimersByTimeAsync(500);
  });
  expect(document.querySelector('[role="tooltip"]')?.textContent).toBe(
    `Show right panel (${expectedRightShortcut})`,
  );
  act(() => {
    rightToggle().dispatchEvent(new MouseEvent("mouseout", { bubbles: true }));
  });
  await act(async () => {
    await vi.advanceTimersByTimeAsync(500);
  });
  const key = (target: EventTarget, altKey = false) => {
    act(() => {
      target.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "b",
          code: "KeyB",
          ctrlKey: true,
          altKey,
          bubbles: true,
        }),
      );
      target.dispatchEvent(
        new KeyboardEvent("keyup", {
          key: "b",
          code: "KeyB",
          ctrlKey: true,
          altKey,
          bubbles: true,
        }),
      );
    });
  };
  key(document);
  expect(
    container.querySelector('button[aria-controls="left-panel"]')?.getAttribute("aria-expanded"),
  ).toBe("false");
  key(document, true);
  expect(rightToggle().getAttribute("aria-expanded")).toBe("true");
  const input = document.createElement("input");
  container.append(input);
  input.focus();
  key(input);
  key(input, true);
  expect(
    container.querySelector('button[aria-controls="left-panel"]')?.getAttribute("aria-expanded"),
  ).toBe("false");
  expect(rightToggle().getAttribute("aria-expanded")).toBe("true");
});

it("shows the left panel of the page's first navigation entry, whatever order the page lists", () => {
  setup();
  act(() =>
    root!.render(
      <Workspace
        navigation={{
          sections: [
            [
              { href: "/home", panel: "files", label: "Files", icon: "F" },
              { href: "/home", panel: "projects", label: "Projects", icon: "P" },
            ],
          ],
        }}
      >
        <WorkspacePage
          title="Home"
          left={[
            { id: "projects", title: "Projects", children: <p>Project list</p> },
            { id: "files", title: "Files", children: <p>File list</p> },
          ]}
        >
          <p>Home content</p>
        </WorkspacePage>
      </Workspace>,
    ),
  );
  const entry = (label: string) =>
    container.querySelector<HTMLButtonElement>(`nav button[aria-label="${label}"]`)!;
  const shown = () => container.querySelector("#left-panel h2")?.textContent;
  expect(shown()).toBe("Files");
  expect(entry("Files").getAttribute("aria-expanded")).toBe("true");
  expect(entry("Projects").getAttribute("aria-expanded")).toBe("false");

  act(() => entry("Projects").click());
  expect(shown()).toBe("Projects");
  expect(entry("Projects").getAttribute("aria-expanded")).toBe("true");
  expect(entry("Files").getAttribute("aria-expanded")).toBe("false");
});
