// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, it } from "vitest";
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
it("renders native navigation and page-owned title, content, and panels", () => {
  setup();
  expect(container.querySelector('nav a[aria-current="page"]')?.getAttribute("href")).toBe("/home");
  expect(container.querySelector("header h1")?.textContent).toBe("Overview");
  expect(container.querySelector("main")?.textContent).toBe("Home content");
  expect(container.querySelector("#left-panel h2")?.textContent).toBe("Projects");
  expect(container.querySelector('#right-panel [role="tab"]')?.textContent).toBe("Assistant");
  expect(container.querySelector('#right-panel [role="tabpanel"]')?.textContent).toBe(
    "Assistant content",
  );
});
it("collapses independently and restores panels through accessible controls", () => {
  setup();
  const toggle = container.querySelector<HTMLButtonElement>('button[aria-controls="left-panel"]')!;
  act(() => toggle.click());
  expect(toggle.getAttribute("aria-expanded")).toBe("false");
  expect(container.querySelector("#left-panel")?.hasAttribute("inert")).toBe(true);
  expect(getComputedStyle(container.querySelector("#right-panel")!).width).toBe("360px");
  act(() => toggle.click());
  expect(toggle.getAttribute("aria-expanded")).toBe("true");
});
it("keeps the right panel's button in the title row and hides the panel from its own button", () => {
  setup();
  const button = () =>
    container.querySelector<HTMLButtonElement>('header button[aria-controls="right-panel"]')!;
  expect(button().textContent).toBe("Assistant");
  expect(button().getAttribute("aria-expanded")).toBe("true");

  act(() =>
    container
      .querySelector<HTMLButtonElement>('#right-panel button[aria-label="Hide right panel"]')!
      .click(),
  );
  expect(container.querySelector("#right-panel")?.hasAttribute("inert")).toBe(true);
  expect(button().getAttribute("aria-expanded")).toBe("false");

  act(() => button().click());
  expect(container.querySelector("#right-panel")?.hasAttribute("inert")).toBe(false);
  expect(button().getAttribute("aria-expanded")).toBe("true");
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

it("toggles panels with keyboard shortcuts and ignores input fields", () => {
  setup();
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
  expect(
    container.querySelector('button[aria-controls="right-panel"]')?.getAttribute("aria-expanded"),
  ).toBe("false");
  const input = document.createElement("input");
  container.append(input);
  input.focus();
  key(input);
  key(input, true);
  expect(
    container.querySelector('button[aria-controls="left-panel"]')?.getAttribute("aria-expanded"),
  ).toBe("false");
  expect(
    container.querySelector('button[aria-controls="right-panel"]')?.getAttribute("aria-expanded"),
  ).toBe("false");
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
