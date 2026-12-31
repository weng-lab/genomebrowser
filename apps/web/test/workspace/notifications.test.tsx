// @vitest-environment jsdom

import { act, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vitest";
import {
  NotificationProvider,
  useNotifications,
  type Notifications,
} from "../../shared/ui/notifications";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

it("keeps notices across pages and isolates late reports from the previous account", () => {
  const root = createRoot(document.createElement("div"));
  let notify: Notifications;
  function Page() {
    const service = useNotifications();
    useEffect(() => {
      notify = service;
    }, [service]);
    return null;
  }
  const render = (account: string, page: string) =>
    act(() => {
      root.render(
        <NotificationProvider scope={account}>
          <Page key={page} />
        </NotificationProvider>,
      );
    });
  const messages = () => document.querySelector('[aria-label="Notifications"]')?.textContent;
  try {
    render("alice", "collections");
    const alice = notify!;
    act(() => {
      alice.error("Save failed");
      alice.info("Added a track");
    });
    render("alice", "settings");
    expect(messages()).toContain("Save failed");
    expect(messages()).toContain("Added a track");
    render("bob", "settings");
    act(() => {
      alice.error("Late response");
      notify.info("Welcome");
    });
    expect(messages()).toBe("Welcome");
  } finally {
    act(() => root.unmount());
  }
});
