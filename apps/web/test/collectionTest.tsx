import { stubLayout } from "./workspaceApp";
import createCache from "@emotion/cache";
import { CacheProvider } from "@emotion/react";
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { onTestFinished, vi } from "vitest";
import { installSessionServer } from "./sessionServer";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

/**
 * Give each grid test a fresh page, including its styles. Otherwise jsdom matches every
 * grid and dialog rule left by earlier tests on each call to getComputedStyle.
 */
export function setupCollectionTest() {
  const server = installSessionServer();
  server.remoteControl.set("user_alice", false);
  stubLayout();
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  // Use one stylesheet for many rules, as Emotion does in production.
  const cache = createCache({ key: "css", speedy: true });
  onTestFinished(() => {
    act(() => root.unmount());
    cache.sheet.flush();
    container.remove();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });
  return {
    server,
    render: (content: ReactNode) =>
      root.render(<CacheProvider value={cache}>{content}</CacheProvider>),
  };
}
