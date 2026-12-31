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

it("keeps details optional and independently expandable on information and errors", () => {
  const root = createRoot(document.createElement("div"));
  function Page() {
    const notify = useNotifications();
    useEffect(() => {
      notify.info("Ready");
      notify.error("Import failed", { details: "Missing column\nTrack name" });
      notify.info("Added tracks", { details: "Genes and peaks" });
    }, [notify]);
    return null;
  }
  try {
    act(() =>
      root.render(
        <NotificationProvider>
          <Page />
        </NotificationProvider>,
      ),
    );
    const details = document.querySelectorAll("details");
    expect(details).toHaveLength(2);
    expect(details[0].open).toBe(false);
    details[0].querySelector("summary")!.click();
    expect(details[0].open).toBe(true);
    expect(details[0].textContent).toContain("Missing column\nTrack name");
    expect(details[1].open).toBe(false);
    expect(details[1].textContent).toContain("Genes and peaks");
  } finally {
    act(() => root.unmount());
  }
});
