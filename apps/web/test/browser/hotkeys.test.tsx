// @vitest-environment jsdom
import { act } from "react";
import { createRoot, hydrateRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  MAC_HOTKEY_STYLE,
  formatAriaKeyShortcuts,
  formatHotkeyDisplay,
  formatHotkeyParts,
  useHotkeyDisplay,
} from "../../shared/ui/hotkeys";
import { setTestPathname } from "../workspaceFixture";
import { Workspace } from "../../shared/workspace/Workspace";
import { WorkspacePage } from "../../shared/workspace/WorkspacePage";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

let root: Root | undefined;
let container: HTMLDivElement | undefined;
const originalPlatform = Object.getOwnPropertyDescriptor(Navigator.prototype, "platform");
const originalUserAgent = Object.getOwnPropertyDescriptor(Navigator.prototype, "userAgent");

function stubNavigatorPlatform(platform: string, userAgent: string) {
  Object.defineProperty(window.navigator, "platform", {
    configurable: true,
    value: platform,
  });
  Object.defineProperty(window.navigator, "userAgent", {
    configurable: true,
    value: userAgent,
  });
}

function restoreNavigatorPlatform() {
  if (originalPlatform) {
    Object.defineProperty(window.navigator, "platform", originalPlatform);
  } else {
    delete (window.navigator as { platform?: string }).platform;
  }
  if (originalUserAgent) {
    Object.defineProperty(window.navigator, "userAgent", originalUserAgent);
  } else {
    delete (window.navigator as { userAgent?: string }).userAgent;
  }
}

function renderWorkspaceElement() {
  return (
    <Workspace navigation={{ sections: [[{ href: "/home", label: "Home", icon: "H" }]] }}>
      <WorkspacePage
        title="Home"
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
    </Workspace>
  );
}

async function hoverTooltipText(button: HTMLElement): Promise<string> {
  act(() => {
    button.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
  });
  await act(async () => {
    await vi.advanceTimersByTimeAsync(500);
  });
  const tooltip = document.querySelector('[role="tooltip"]');
  expect(tooltip).not.toBeNull();
  const text = tooltip!.textContent ?? "";
  act(() => {
    button.dispatchEvent(new MouseEvent("mouseout", { bubbles: true }));
  });
  await act(async () => {
    await vi.advanceTimersByTimeAsync(100);
  });
  await act(async () => {
    await vi.advanceTimersByTimeAsync(500);
  });
  expect(document.querySelector('[role="tooltip"]')).toBeNull();
  return text;
}

afterEach(() => {
  act(() => root?.unmount());
  root = undefined;
  container?.remove();
  container = undefined;
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  restoreNavigatorPlatform();
});

describe("hotkey formatting helpers", () => {
  it("defaults macOS presentation to words", () => {
    expect(MAC_HOTKEY_STYLE).toBe("words");
  });

  it("formats display strings across macOS, Windows, and Linux in words and symbols modes", () => {
    expect(formatHotkeyDisplay("Control+B", { platform: "mac" })).toBe("Control+B");
    expect(formatHotkeyDisplay("Control+Alt+B", { platform: "mac" })).toBe("Control+Option+B");
    expect(formatHotkeyDisplay("Mod+K", { platform: "mac" })).toBe("Cmd+K");

    expect(formatHotkeyDisplay("Control+B", { platform: "mac", macStyle: "symbols" })).toBe("⌃B");
    expect(formatHotkeyDisplay("Control+Alt+B", { platform: "mac", macStyle: "symbols" })).toBe(
      "⌃⌥B",
    );
    expect(formatHotkeyDisplay("Mod+K", { platform: "mac", macStyle: "symbols" })).toBe("⌘K");

    for (const platform of ["windows", "linux"] as const) {
      expect(formatHotkeyDisplay("Control+B", { platform })).toBe("Ctrl+B");
      expect(formatHotkeyDisplay("Control+Alt+B", { platform })).toBe("Ctrl+Alt+B");
      expect(formatHotkeyDisplay("Mod+K", { platform })).toBe("Ctrl+K");
      expect(formatHotkeyDisplay("Control+Alt+B", { platform, macStyle: "symbols" })).toBe(
        "Ctrl+Alt+B",
      );
    }
  });

  it("formats individual keycap parts consistently with display strings", () => {
    expect(formatHotkeyParts("Control+B", { platform: "mac" })).toEqual(["Control", "B"]);
    expect(formatHotkeyParts("Control+Alt+B", { platform: "mac" })).toEqual([
      "Control",
      "Option",
      "B",
    ]);
    expect(formatHotkeyParts("Mod+K", { platform: "mac" })).toEqual(["Cmd", "K"]);

    expect(formatHotkeyParts("Control+Alt+B", { platform: "mac", macStyle: "symbols" })).toEqual([
      "⌃",
      "⌥",
      "B",
    ]);
    expect(formatHotkeyParts("Mod+K", { platform: "mac", macStyle: "symbols" })).toEqual([
      "⌘",
      "K",
    ]);

    expect(formatHotkeyParts("Control+Alt+B", { platform: "windows" })).toEqual([
      "Ctrl",
      "Alt",
      "B",
    ]);
    expect(formatHotkeyParts("Mod+K", { platform: "linux" })).toEqual(["Ctrl", "K"]);
  });

  it("derives WAI-ARIA aria-keyshortcuts using DOM KeyboardEvent.key names", () => {
    for (const platform of [undefined, "mac", "windows", "linux"] as const) {
      expect(formatAriaKeyShortcuts("Control+B", platform)).toBe("Control+b");
      expect(formatAriaKeyShortcuts("Control+Alt+B", platform)).toBe("Control+Alt+b");
    }

    expect(formatAriaKeyShortcuts("Control+Shift+B")).toBe("Control+Shift+B");
    expect(formatAriaKeyShortcuts("Control++")).toBe("Control+Plus");

    expect(formatAriaKeyShortcuts("Mod+K")).toBeUndefined();
    expect(formatAriaKeyShortcuts("Mod+K", "mac")).toBe("Meta+k");
    expect(formatAriaKeyShortcuts("Mod+K", "windows")).toBe("Control+k");
    expect(formatAriaKeyShortcuts("Mod+K", "linux")).toBe("Control+k");

    expect(formatAriaKeyShortcuts({ key: "K", mod: true })).toBeUndefined();
    expect(formatAriaKeyShortcuts({ key: "K", mod: true }, "mac")).toBe("Meta+k");
    expect(formatAriaKeyShortcuts({ key: "K", mod: true }, "linux")).toBe("Control+k");

    expect(formatAriaKeyShortcuts({ code: "KeyB", ctrl: true })).toBeUndefined();
  });
});

describe("platform-aware panel shortcut tooltips", () => {
  it.each([
    {
      name: "macOS",
      platform: "MacIntel",
      userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)",
      leftTooltip: "Hide left panel (Control+B)",
      rightTooltip: "Show right panel (Control+Option+B)",
    },
    {
      name: "Windows",
      platform: "Win32",
      userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64)",
      leftTooltip: "Hide left panel (Ctrl+B)",
      rightTooltip: "Show right panel (Ctrl+Alt+B)",
    },
    {
      name: "Linux",
      platform: "Linux x86_64",
      userAgent: "Mozilla/5.0 (X11; Linux x86_64)",
      leftTooltip: "Hide left panel (Ctrl+B)",
      rightTooltip: "Show right panel (Ctrl+Alt+B)",
    },
  ])(
    "shows $name key names in panel toggle tooltips while keeping ARIA key names invariant",
    async ({ platform, userAgent, leftTooltip, rightTooltip }) => {
      vi.useFakeTimers();
      stubNavigatorPlatform(platform, userAgent);
      setTestPathname("/home");
      container = document.createElement("div");
      document.body.append(container);
      root = createRoot(container);
      await act(async () => {
        root!.render(renderWorkspaceElement());
        await vi.advanceTimersByTimeAsync(50);
      });

      const leftToggle = container.querySelector<HTMLButtonElement>(
        'button[aria-controls="left-panel"]',
      )!;
      const rightToggle = container.querySelector<HTMLButtonElement>(
        'button[aria-controls="right-panel"]',
      )!;

      expect(leftToggle.getAttribute("aria-keyshortcuts")).toBe("Control+b");
      expect(rightToggle.getAttribute("aria-keyshortcuts")).toBe("Control+Alt+b");
      expect(await hoverTooltipText(leftToggle)).toBe(leftTooltip);
      expect(await hoverTooltipText(rightToggle)).toBe(rightTooltip);
    },
  );

  it("formats hotkeys reactively via useHotkeyDisplay", () => {
    stubNavigatorPlatform("MacIntel", "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)");
    function Sample() {
      return <span>{useHotkeyDisplay("Control+Alt+B")}</span>;
    }
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    act(() => root!.render(<Sample />));
    expect(container.textContent).toBe("Control+Option+B");
  });

  it("hydrates on macOS without warnings or a wrong-platform SSR tooltip", async () => {
    setTestPathname("/home");
    vi.stubGlobal("navigator", undefined);
    const html = renderToString(renderWorkspaceElement());
    vi.unstubAllGlobals();

    expect(html).toContain('aria-keyshortcuts="Control+b"');
    expect(html).toContain('aria-keyshortcuts="Control+Alt+b"');
    expect(html).not.toContain("Ctrl+Alt+B");
    expect(html).not.toContain("Control+Option+B");

    vi.useFakeTimers();
    stubNavigatorPlatform("MacIntel", "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)");
    container = document.createElement("div");
    container.innerHTML = html;
    document.body.append(container);

    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    await act(async () => {
      root = hydrateRoot(container!, renderWorkspaceElement());
      await vi.advanceTimersByTimeAsync(50);
    });
    expect(errorSpy).not.toHaveBeenCalled();

    const rightToggle = container.querySelector<HTMLButtonElement>(
      'button[aria-controls="right-panel"]',
    )!;
    expect(await hoverTooltipText(rightToggle)).toBe("Show right panel (Control+Option+B)");
  });
});
