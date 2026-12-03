// @vitest-environment jsdom
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, it } from "vitest";
import { setTestPathname } from "./workspaceFixture";
import { useOpenTab } from "../shared/workspace/panels/rightTabs";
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

function Counter({ name }: { name: string }) {
  const [count, setCount] = useState(0);
  return <button onClick={() => setCount((value) => value + 1)}>{`${name} ${count}`}</button>;
}

function Opener() {
  const openTab = useOpenTab();
  return (
    <>
      <button onClick={() => openTab("settings")}>Open settings</button>
      <button onClick={() => openTab("download")}>Open download</button>
    </>
  );
}

function setup() {
  setTestPathname("/browser");
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() =>
    root!.render(
      <Workspace navigation={{ sections: [] }}>
        <WorkspacePage
          title="Browser"
          right={[
            { id: "assist", title: "Assist", icon: <span />, children: <Counter name="Assist" /> },
            {
              id: "settings",
              title: "Settings",
              icon: <span />,
              children: <Counter name="Settings" />,
            },
            {
              id: "download",
              title: "Download",
              icon: <span />,
              children: <Counter name="Download" />,
            },
          ]}
        >
          <Opener />
        </WorkspacePage>
      </Workspace>,
    ),
  );
}

const tabs = () =>
  [...container.querySelectorAll('#right-panel [role="tab"]')].map((tab) => tab.textContent);
const selected = () =>
  container.querySelector('#right-panel [role="tab"][aria-selected="true"]')?.textContent;
const shownContent = () =>
  container.querySelector<HTMLElement>('#right-panel [role="tabpanel"]:not([hidden])')?.textContent;
const panelHidden = () => container.querySelector("#right-panel")!.hasAttribute("inert");
const click = (selector: string) =>
  act(() => container.querySelector<HTMLElement>(selector)!.click());
const clickText = (text: string) =>
  act(() =>
    [...container.querySelectorAll<HTMLButtonElement>("button")]
      .find((button) => button.textContent === text)!
      .click(),
  );
const close = (title: string) => click(`#right-panel [aria-label="Close ${title}"]`);
const mainButton = 'header button[aria-controls="right-panel"]';

it("opens only the main tab at first, and opens another tab once however often it is asked", () => {
  setup();
  expect(tabs()).toEqual(["Assist"]);
  expect(shownContent()).toBe("Assist 0");

  clickText("Open settings");
  clickText("Open settings");
  expect(tabs()).toEqual(["Assist", "Settings"]);
  expect(selected()).toBe("Settings");
  expect(shownContent()).toBe("Settings 0");
});

it("opens a tab and shows the panel after the panel was hidden", () => {
  setup();
  click('#right-panel button[aria-label="Hide right panel"]');
  expect(panelHidden()).toBe(true);
  clickText("Open settings");
  expect(panelHidden()).toBe(false);
  expect(selected()).toBe("Settings");
});

it("keeps open tabs' state while another shows, and discards it when a tab closes", () => {
  setup();
  clickText("Open settings");
  clickText("Settings 0");
  click('#right-panel [role="tab"]');
  expect(shownContent()).toBe("Assist 0");
  clickText("Open settings");
  expect(shownContent()).toBe("Settings 1");

  close("Settings");
  clickText("Open settings");
  expect(shownContent()).toBe("Settings 0");
});

it("reopens a closed main tab as it was from the title row's button", () => {
  setup();
  clickText("Assist 0");
  clickText("Open settings");
  click('#right-panel [role="tab"]');
  close("Assist");
  expect(tabs()).toEqual(["Settings"]);

  click(mainButton);
  expect(tabs()).toEqual(["Settings", "Assist"]);
  expect(shownContent()).toBe("Assist 1");
});

it("shows the next tab when the shown one closes, and hides the panel when the last closes", () => {
  setup();
  clickText("Open settings");
  clickText("Open download");
  click('#right-panel [role="tab"]:nth-child(2)');
  expect(selected()).toBe("Settings");

  close("Settings");
  expect(selected()).toBe("Download");
  close("Download");
  expect(selected()).toBe("Assist");
  close("Assist");
  expect(panelHidden()).toBe(true);
  expect(container.querySelector(mainButton)!.getAttribute("aria-expanded")).toBe("false");

  click(mainButton);
  expect(panelHidden()).toBe(false);
  expect(tabs()).toEqual(["Assist"]);
});

it("closes the focused tab with Delete and focuses the tab that shows next", () => {
  setup();
  clickText("Open settings");
  const settings = container.querySelectorAll<HTMLElement>('#right-panel [role="tab"]')[1];
  settings.focus();
  act(() => {
    settings.dispatchEvent(new KeyboardEvent("keydown", { key: "Delete", bubbles: true }));
  });
  expect(tabs()).toEqual(["Assist"]);
  expect(document.activeElement?.textContent).toBe("Assist");
});
