/**
 * The ids of the browser's left panels: its tools, every saved session, and tracks to add from
 * collections. Navigation entries name them to choose between them.
 */
export const browserPanels = { tools: "tools", sessions: "sessions", tracks: "tracks" } as const;

const TRACK_SETTINGS = "settings/";
const TRACK_SET_SETTINGS = "set-settings/";

/**
 * The ids of the browser's right panel tabs. AI Assist is the main tab; tools open their own
 * tabs beside it, and each track's or track set's settings open in a tab of their own.
 */
export const browserTabs = {
  assist: "assist",
  downloadImage: "download-image",
  sortTracks: "sort-tracks",
  trackSettings: (trackId: string) => `${TRACK_SETTINGS}${trackId}`,
  trackSetSettings: (trackSetId: string) => `${TRACK_SET_SETTINGS}${trackSetId}`,
} as const;

/** The track whose settings the tab with `id` shows, if it shows a track's settings. */
export function trackSettingsTabTrack(id: string): string | undefined {
  return id.startsWith(TRACK_SETTINGS) ? id.slice(TRACK_SETTINGS.length) : undefined;
}

/** The track set whose settings the tab with `id` shows, if it shows a track set's settings. */
export function trackSetSettingsTabSet(id: string): string | undefined {
  return id.startsWith(TRACK_SET_SETTINGS) ? id.slice(TRACK_SET_SETTINGS.length) : undefined;
}
