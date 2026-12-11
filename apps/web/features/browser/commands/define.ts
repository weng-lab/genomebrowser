import type { BrowserImage, GenomeBrowserStores } from "@weng-lab/genomebrowser";
import type { z } from "zod";
import {
  defineBrowserCommand as defineGenericBrowserCommand,
  defineStateCommand as defineGenericStateCommand,
} from "../../../platform/commands";
import type {
  BrowserCommand as GenericBrowserCommand,
  StateCommand as GenericStateCommand,
} from "../../../platform/commands";
import type { BrowserSnapshot } from "../snapshot";
import type { TrackRequest, UrlTracksOutcome } from "../urlTracks";

/**
 * What a browser command acts on in the browser tab: the open browser's
 * stores and browser actions that need DOM or browser-side fetch/CORS access.
 */
export type BrowserCommandApp = {
  stores: GenomeBrowserStores;
  /** Export the rendered browser, named after its region unless `filename` is given. */
  exportImage: (
    format: BrowserImage["format"],
    options: { scale: number; includeTitles: boolean; includeRuler: boolean; filename?: string },
    signal: AbortSignal,
  ) => Promise<BrowserImage>;
  /** Show an exported image to the user, who decides whether to download it. */
  showImage: (image: BrowserImage) => void;
  /** Check that the browser can read each file URL as a track, then add every track below the others, or none. */
  addTracksFromUrls: (
    requests: readonly TrackRequest[],
    signal: AbortSignal,
  ) => Promise<UrlTracksOutcome>;
};

export function defineStateCommand<Params extends z.ZodObject, Result extends z.ZodObject>(
  command: Omit<GenericStateCommand<BrowserSnapshot, Params, Result>, "target">,
): GenericStateCommand<BrowserSnapshot, Params, Result> {
  return defineGenericStateCommand(command);
}

export function defineBrowserCommand<Params extends z.ZodObject, Result extends z.ZodObject>(
  command: Omit<GenericBrowserCommand<BrowserCommandApp, Params, Result>, "target">,
): GenericBrowserCommand<BrowserCommandApp, Params, Result> {
  return defineGenericBrowserCommand(command);
}
