/**
 * The ids of the browser's left panels: its tools, every saved session, and tracks to add from
 * collections. Navigation entries name them to choose between them.
 */
export const browserPanels = { tools: "tools", sessions: "sessions", tracks: "tracks" } as const;

const TRACK_SETTINGS = "settings/";

/**
 * The ids of the browser's right panel tabs. AI Assist is the main tab; tools open their own
 * tabs beside it, and each track's settings open in a tab of their own.
 */
export const browserTabs = {
  assist: "assist",
  downloadImage: "download-image",
  sortTracks: "sort-tracks",
  trackSettings: (trackId: string) => `${TRACK_SETTINGS}${trackId}`,
} as const;

/** The track whose settings the tab with `id` shows, if it shows a track's settings. */
export function trackSettingsTabTrack(id: string): string | undefined {
  return id.startsWith(TRACK_SETTINGS) ? id.slice(TRACK_SETTINGS.length) : undefined;
}
