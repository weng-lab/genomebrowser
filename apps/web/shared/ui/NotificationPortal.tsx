"use client";

import { useLayoutEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

/** The stack keeps one portal target, even when it moves into a modal. */
export function NotificationPortal({ children }: { children: ReactNode }) {
  const [host, setHost] = useState<HTMLDivElement | null>(null);
  useLayoutEffect(() => {
    const node = document.createElement("div");
    node.dataset.notificationHost = "";
    node.style.display = "contents";
    document.body.append(node);
    setHost(node);
    return () => node.remove();
  }, []);
  return host && createPortal(children, host);
}

/**
 * MUI hides body siblings and traps focus inside the top dialog or popover.
 * Move the stack back before the modal detaches so countdowns keep running.
 */
export function moveNotificationsIntoModal(modal: HTMLDivElement | null) {
  const paper = modal?.querySelector(".MuiDialog-paper, .MuiPopover-paper");
  const host = modal?.ownerDocument.querySelector("[data-notification-host]");
  if (!host || !paper) return;
  const previous = host.parentElement;
  move(host, paper);
  return () => {
    if (host.parentElement === paper)
      move(host, previous?.isConnected ? previous : host.ownerDocument.body);
  };
}

function move(host: Element, target: Element) {
  host.removeAttribute("aria-hidden");
  if (typeof target.moveBefore === "function") return target.moveBefore(host, null);

  // In browsers without moveBefore, appending restarts CSS animations.
  const timers = Array.from(host.querySelectorAll("[data-countdown]"), (line) => ({
    line,
    elapsed: line.getAnimations?.()[0]?.currentTime,
  }));
  target.append(host);
  for (const { line, elapsed } of timers) {
    const animation = line.getAnimations?.()[0];
    if (animation && elapsed !== undefined && elapsed !== null) animation.currentTime = elapsed;
  }
}
