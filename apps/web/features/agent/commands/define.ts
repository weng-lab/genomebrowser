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
import type { TrackRequest, UrlTracksOutcome } from "../../browser/urlTracks";
import type { SessionSnapshot } from "../../sessions/snapshot.ts";

export { longestCommandMs };
export type { CommandFailure, CommandOutcome };
export type StateCommandOutcome<Value> = GenericStateCommandOutcome<SessionSnapshot, Value>;

/**
 * What a browser-only command acts on in the browser tab: the open session's
 * stores and app actions that need DOM or browser-side fetch/CORS access.
 */
export type CommandApp = {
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
  /** The agent's hold on the browser, which keeps the user's edits waiting while it works. */
  control: { take(): void; release(): void };
};

/**
 * A command that operates purely on `SessionSnapshot`. MCP runs it directly on
 * the server (with 0..N open tabs) through `SessionService`.
 */
export type StateCommand<
  Params extends z.ZodObject = z.ZodObject,
  Result extends z.ZodObject = z.ZodObject,
> = GenericStateCommand<SessionSnapshot, Params, Result>;

/**
 * A command that requires browser DOM/CORS access (`export_image`, `add_tracks_from_urls`).
 * MCP relays it to the session's attached browser tab.
 */
export type BrowserCommand<
  Params extends z.ZodObject = z.ZodObject,
  Result extends z.ZodObject = z.ZodObject,
> = GenericBrowserCommand<CommandApp, Params, Result>;

export type Command<
  Params extends z.ZodObject = z.ZodObject,
  Result extends z.ZodObject = z.ZodObject,
> = GenericCommand<SessionSnapshot, CommandApp, Params, Result>;

export function defineStateCommand<Params extends z.ZodObject, Result extends z.ZodObject>(
  command: Omit<StateCommand<Params, Result>, "target">,
): StateCommand<Params, Result> {
  return defineGenericStateCommand(command);
}

export function defineBrowserCommand<Params extends z.ZodObject, Result extends z.ZodObject>(
  command: Omit<BrowserCommand<Params, Result>, "target">,
): BrowserCommand<Params, Result> {
  return defineGenericBrowserCommand(command);
}
