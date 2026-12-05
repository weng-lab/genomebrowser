import type { BrowserImage, GenomeBrowserStores } from "@weng-lab/genomebrowser";
import type { z } from "zod";
import {
  defineBrowserCommand as defineGenericBrowserCommand,
  defineStateCommand as defineGenericStateCommand,
  longestCommandMs,
  type BrowserCommand as GenericBrowserCommand,
  type Command as GenericCommand,
  type CommandFailure,
  type CommandOutcome,
  type StateCommand as GenericStateCommand,
  type StateCommandOutcome as GenericStateCommandOutcome,
} from "../../../platform/commands";
import type { BrowserSnapshot } from "../snapshot";
import type { TrackRequest, UrlTracksOutcome } from "../urlTracks";

export { longestCommandMs };
export type { CommandFailure, CommandOutcome };
export type BrowserStateCommandOutcome<Value> = GenericStateCommandOutcome<BrowserSnapshot, Value>;

/**
 * What a browser command acts on in the browser tab: the open session's
 * stores and browser actions that need DOM or browser-side fetch/CORS access.
 */
export type BrowserCommandApp = {
  stores: GenomeBrowserStores;
  /** Export the rendered browser, named after its region unless `filename` is given. */
  exportImage(
    format: BrowserImage["format"],
    options: { scale: number; includeTitles: boolean; includeRuler: boolean; filename?: string },
    signal: AbortSignal,
  ): Promise<BrowserImage>;
  /** Show an exported image to the user, who decides whether to download it. */
  showImage(image: BrowserImage): void;
  /** Check that the browser can read each file URL as a track, then add every track below the others, or none. */
  addTracksFromUrls(
    requests: readonly TrackRequest[],
    signal: AbortSignal,
  ): Promise<UrlTracksOutcome>;
};

/**
 * A browser command that operates purely on `BrowserSnapshot`. MCP runs it directly on
 * the server (with 0..N open tabs) through `SessionService`.
 */
export type BrowserStateCommand<
  Params extends z.ZodObject = z.ZodObject,
  Result extends z.ZodObject = z.ZodObject,
> = GenericStateCommand<BrowserSnapshot, Params, Result>;

/**
 * A browser command that requires browser DOM/CORS access (`export_image`, `add_tracks_from_urls`).
 * MCP relays it to the session's attached browser tab.
 */
export type BrowserTabCommand<
  Params extends z.ZodObject = z.ZodObject,
  Result extends z.ZodObject = z.ZodObject,
> = GenericBrowserCommand<BrowserCommandApp, Params, Result>;

export type BrowserFeatureCommand<
  Params extends z.ZodObject = z.ZodObject,
  Result extends z.ZodObject = z.ZodObject,
> = GenericCommand<BrowserSnapshot, BrowserCommandApp, Params, Result>;

export function defineStateCommand<Params extends z.ZodObject, Result extends z.ZodObject>(
  command: Omit<BrowserStateCommand<Params, Result>, "target">,
): BrowserStateCommand<Params, Result> {
  return defineGenericStateCommand(command);
}

export function defineBrowserCommand<Params extends z.ZodObject, Result extends z.ZodObject>(
  command: Omit<BrowserTabCommand<Params, Result>, "target">,
): BrowserTabCommand<Params, Result> {
  return defineGenericBrowserCommand(command);
}
