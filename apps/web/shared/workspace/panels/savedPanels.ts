import { z } from "zod";

/**
 * What this browser keeps of the side panels across reloads, in `localStorage`: the right
 * panel's width, and for each right panel scope, such as a session, its tabs and what they
 * remember. It stays on this device and is never sent to the server, so two windows on one
 * scope do not open each other's tabs. Storage can be missing or full, as in a private window,
 * so every read falls back to nothing and every write may silently do nothing.
 */
const WIDTH_KEY = "workspace:right-panel-width";
const TABS_KEY = "workspace:right-panel-tabs";
/** Scopes kept at most, the least recently saved forgotten first, as deleted sessions are. */
const MAX_SCOPES = 20;

const savedTabsSchema = z.object({
  /** Open tab ids, in strip order. */
  open: z.array(z.string()),
  /** The id of the tab the panel shows. */
  active: z.string().optional(),
  /** The open tabs that are previews. Saves from before previews existed have none. */
  previews: z.array(z.string()).optional(),
  /** Whether the panel shows. */
  visible: z.boolean(),
  /** What each tab kept with `useTabMemory`, by tab id. `useTabMemory` checks each value. */
  memory: z.record(z.string(), z.unknown()),
  savedAt: z.number(),
});
export type SavedTabs = Omit<z.infer<typeof savedTabsSchema>, "savedAt">;
type SavedScope = z.infer<typeof savedTabsSchema>;

function read(key: string): unknown {
  try {
    const text = globalThis.localStorage?.getItem(key);
    return text ? JSON.parse(text) : undefined;
  } catch {
    return undefined;
  }
}

function write(key: string, value: unknown) {
  try {
    globalThis.localStorage?.setItem(key, JSON.stringify(value));
  } catch {
    // Storage is unavailable or full; the panel keeps working, unsaved.
  }
}

/**
 * Every scope's saved tabs. Each scope is checked on its own, so one unreadable scope is
 * forgotten without losing the others when the next save writes them back.
 */
function readScopes(): Record<string, SavedScope> {
  const parsed = z.record(z.string(), z.unknown()).safeParse(read(TABS_KEY));
  if (!parsed.success) return {};
  const scopes: Record<string, SavedScope> = {};
  for (const [scope, value] of Object.entries(parsed.data)) {
    const tabs = savedTabsSchema.safeParse(value);
    if (tabs.success) scopes[scope] = tabs.data;
  }
  return scopes;
}

/** The right panel's saved width, or nothing if none is saved. */
export function readSavedWidth(): number | undefined {
  const parsed = z.number().finite().safeParse(read(WIDTH_KEY));
  return parsed.success ? parsed.data : undefined;
}

export function saveWidth(width: number) {
  write(WIDTH_KEY, width);
}

/** The right panel's tabs saved for `scope`, or nothing if none are. */
export function readSavedTabs(scope: string): SavedTabs | undefined {
  return readScopes()[scope];
}

/** Saves `changes` over what `scope` has saved, and forgets the least recently saved scopes. */
export function saveTabs(scope: string, changes: Partial<SavedTabs>) {
  const scopes = readScopes();
  const saved = scopes[scope] ?? { open: [], visible: false, memory: {} };
  scopes[scope] = { ...saved, ...changes, savedAt: Date.now() };
  const kept = Object.entries(scopes)
    .sort(([, a], [, b]) => b.savedAt - a.savedAt)
    .slice(0, MAX_SCOPES);
  write(TABS_KEY, Object.fromEntries(kept));
}
