import { addTracksFromUrls } from "./addTracksFromUrls";
import { exportImage } from "./exportImage";
import { listTracks } from "./listTracks";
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
] as const;

export type {
  BrowserCommandApp,
  BrowserFeatureCommand,
  BrowserStateCommand,
  BrowserStateCommandOutcome,
  BrowserTabCommand,
  CommandFailure,
  CommandOutcome,
} from "./define";
export { longestCommandMs } from "./define";
