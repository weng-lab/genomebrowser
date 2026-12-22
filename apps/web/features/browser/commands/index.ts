import { addTracksFromUrls } from "./addTracksFromUrls";
import { exportImage } from "./exportImage";
import { listTracks } from "./listTracks";
import { removeTracks } from "./removeTracks";
import { setRegion } from "./setRegion";
import { setTrackMetadata } from "./setTrackMetadata";
import { sortTracks } from "./sortTracks";

/**
 * Every browser-owned agent command: state commands run on `SessionService` on
 * the server, and browser commands relay to the attached browser tab.
 */
export const browserCommands = [
  setRegion,
  exportImage,
  sortTracks,
  addTracksFromUrls,
  listTracks,
  setTrackMetadata,
  removeTracks,
] as const;

export type { BrowserCommandApp } from "./define";
