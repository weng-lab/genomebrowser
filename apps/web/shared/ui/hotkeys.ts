"use client";

import {
  detectPlatform,
  formatForDisplay,
  parseRegisterableHotkey,
  type FormatDisplayOptions,
  type RegisterableHotkey,
} from "@tanstack/react-hotkeys";
import { useSyncExternalStore } from "react";

export type HotkeyPlatform = NonNullable<FormatDisplayOptions["platform"]>;
export type MacHotkeyStyle = "words" | "symbols";

/**
 * App-wide macOS presentation style for formatted shortcuts.
 * - `"words"`: `Control+B`, `Control+Option+B`, `Cmd+K`
 * - `"symbols"`: `⌃B`, `⌃⌥B`, `⌘K`
 */
export const MAC_HOTKEY_STYLE: MacHotkeyStyle = "words";

export type FormatHotkeyOptions = {
  platform: HotkeyPlatform;
  macStyle?: MacHotkeyStyle;
};

const subscribeNever = () => () => {};

function buildDisplayOptions({
  platform,
  macStyle = MAC_HOTKEY_STYLE,
}: FormatHotkeyOptions): Omit<FormatDisplayOptions, "parts"> {
  if (platform === "mac" && macStyle === "symbols") {
    return {
      platform,
      useSymbols: { modifiers: true, keys: false },
      separatorToken: "",
    };
  }
  return {
    platform,
    useSymbols: false,
  };
}

function usesPlatformMod(hotkey: RegisterableHotkey): boolean {
  if (typeof hotkey !== "string") {
    return Boolean(hotkey.mod);
  }
  return hotkey
    .split("+")
    .slice(0, -1)
    .some((part) => {
      const normalized = part.trim().toLowerCase();
      return normalized === "mod" || normalized === "commandorcontrol";
    });
}

/**
 * Formats a hotkey for user-facing display on a specific platform (e.g., tooltips).
 * Requires an explicit `platform` so formatting stays deterministic and SSR-safe.
 */
export function formatHotkeyDisplay(
  hotkey: RegisterableHotkey,
  options: FormatHotkeyOptions,
): string {
  return formatForDisplay(hotkey, buildDisplayOptions(options));
}

/**
 * Formats a hotkey into individual keycap labels for a specific platform (e.g., `<kbd>` parts).
 */
export function formatHotkeyParts(
  hotkey: RegisterableHotkey,
  options: FormatHotkeyOptions,
): string[] {
  return formatForDisplay(hotkey, { ...buildDisplayOptions(options), parts: true });
}

/**
 * Derives a WAI-ARIA `aria-keyshortcuts` value using DOM `KeyboardEvent.key` names.
 *
 * Literal bindings (without `Mod`) are platform-invariant and return immediately even when
 * `platform` is `undefined` (during SSR). Bindings using `Mod` return `undefined` until
 * `platform` is known so SSR and client hydration always match. Physical `code`-only bindings
 * return `undefined`.
 */
export function formatAriaKeyShortcuts(
  hotkey: RegisterableHotkey,
  platform?: HotkeyPlatform,
): string | undefined {
  if (usesPlatformMod(hotkey) && platform === undefined) {
    return undefined;
  }
  const parsed = parseRegisterableHotkey(hotkey, platform ?? "linux");
  if (parsed.code !== undefined) {
    return undefined;
  }
  let key = parsed.key;
  if (key === "+") {
    key = "Plus";
  } else if (/^[A-Z]$/.test(key) && !parsed.shift) {
    key = key.toLowerCase();
  }
  return [...parsed.modifiers, key].join("+");
}

/**
 * Returns the browser platform (`"mac"`, `"windows"`, or `"linux"`) after hydration, and
 * `undefined` during SSR and the initial hydration pass so server and client HTML match.
 */
export function useHotkeyPlatform(): HotkeyPlatform | undefined {
  return useSyncExternalStore(subscribeNever, detectPlatform, () => undefined);
}

/**
 * Formats a hotkey for display on the active platform after hydration, returning `undefined`
 * during SSR and the initial hydration pass.
 */
export function useHotkeyDisplay(
  hotkey: RegisterableHotkey,
  macStyle: MacHotkeyStyle = MAC_HOTKEY_STYLE,
): string | undefined {
  const platform = useHotkeyPlatform();
  return platform ? formatHotkeyDisplay(hotkey, { platform, macStyle }) : undefined;
}
