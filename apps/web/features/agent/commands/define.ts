import type { z } from "zod";
import {
  defineBrowserCommand as defineGenericBrowserCommand,
  type BrowserCommand as GenericBrowserCommand,
  type CommandFailure,
  type CommandOutcome,
} from "../../../platform/commands";

export type { CommandFailure, CommandOutcome };

/** What an agent control command acts on in the browser tab. */
export type ControlCommandApp = {
  /** The agent's hold on the browser, which keeps the user's edits waiting while it works. */
  control: { take(): void; release(): void };
};

export type ControlBrowserCommand<
  Params extends z.ZodObject = z.ZodObject,
  Result extends z.ZodObject = z.ZodObject,
> = GenericBrowserCommand<ControlCommandApp, Params, Result>;

export function defineBrowserCommand<Params extends z.ZodObject, Result extends z.ZodObject>(
  command: Omit<ControlBrowserCommand<Params, Result>, "target">,
): ControlBrowserCommand<Params, Result> {
  return defineGenericBrowserCommand(command);
}
