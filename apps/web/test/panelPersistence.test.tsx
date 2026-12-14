// @vitest-environment jsdom

import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vitest";
import { Workspace } from "../shared/workspace/Workspace";
import { WorkspacePage } from "../shared/workspace/WorkspacePage";
import { setTestPathname } from "./workspaceFixture";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

it("retains panel state across page remounts and resets them with the workspace", () => {
  function Center() {
    return <p>Main content</p>;
  }
  function Right() {
    return <p>Tools</p>;
  }
  function Left() {
    const [count, setCount] = useState(0);
    return (
      <button type="button" onClick={() => setCount((value) => value + 1)}>
        Count {count}
      </button>
    );
  }
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const render = (pageId: string, key = "workspace") => {
    setTestPathname(`/${pageId}`);
    act(() =>
      root.render(
        <Workspace key={key} navigation={{ sections: [] }}>
          <WorkspacePage
            key={pageId}
            title={pageId}
            left={pageId === "c" ? undefined : { title: "Items", children: <Left /> }}
            right={
              pageId === "c"
                ? undefined
                : [{ id: "tools", title: "Tools", icon: <span />, children: <Right /> }]
            }
          >
            <Center />
          </WorkspacePage>
        </Workspace>,
      ),
    );
  };
  const handle = () =>
    container.querySelector<HTMLElement>('[role="separator"][aria-controls="left-panel"]')!;
  const counter = () => container.querySelector<HTMLButtonElement>("#left-panel button")!;
  try {
    render("a");
    act(() => counter().click());
    act(() => {
      handle().dispatchEvent(new KeyboardEvent("keydown", { key: "End", bubbles: true }));
    });
    expect(handle().getAttribute("aria-valuenow")).toBe("480");
    expect(counter().textContent).toBe("Count 1");

    render("b");
    expect(handle().getAttribute("aria-valuenow")).toBe("480");
    expect(counter().textContent).toBe("Count 0");
    act(() =>
      container.querySelector<HTMLButtonElement>('button[aria-controls="left-panel"]')!.click(),
    );
    render("c");
    expect(container.querySelector("#left-panel button")).toBeNull();
    render("a");
    expect(handle().getAttribute("aria-valuenow")).toBe("480");
    expect(counter().textContent).toBe("Count 0");
    expect(container.querySelector("#left-panel")?.hasAttribute("inert")).toBe(true);
    act(() =>
      container.querySelector<HTMLButtonElement>('button[aria-controls="left-panel"]')!.click(),
    );
    expect(getComputedStyle(container.querySelector("#left-panel")!).width).toBe("480px");
    render("a", "fresh-workspace");
    expect(handle().getAttribute("aria-valuenow")).toBe("300");

    // The right panel's width is saved in this browser, so a new workspace, as after a
    // reload, keeps it.
    const rightHandle = () =>
      container.querySelector<HTMLElement>('[role="separator"][aria-controls="right-panel"]')!;
    act(() => {
      rightHandle().dispatchEvent(new KeyboardEvent("keydown", { key: "End", bubbles: true }));
    });
    expect(rightHandle().getAttribute("aria-valuenow")).toBe("720");
    // It is saved once it settles, not on every change, or at once when the page hides.
    expect(localStorage.getItem("workspace:right-panel-width")).toBeNull();
    act(() => {
      window.dispatchEvent(new Event("pagehide"));
    });
    expect(localStorage.getItem("workspace:right-panel-width")).toBe("720");
    render("a", "reloaded-workspace");
    expect(rightHandle().getAttribute("aria-valuenow")).toBe("720");
  } finally {
    act(() => root.unmount());
    container.remove();
    localStorage.clear();
  }
});
