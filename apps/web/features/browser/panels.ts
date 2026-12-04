/**
 * The ids of the browser's left panels: its tools and every saved session. Navigation entries
 * name them to choose between them.
 */
export const browserPanels = { tools: "tools", sessions: "sessions" } as const;

/**
 * The ids of the browser's right panel tabs. AI Assist is the main tab; tools open their own
 * tabs beside it.
 */
export const browserTabs = {
  assist: "assist",
  downloadImage: "download-image",
  sortTracks: "sort-tracks",
} as const;
