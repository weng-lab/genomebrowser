import type { z } from "zod";
import { defineBrowserCommand as defineGenericBrowserCommand } from "../../../platform/commands";
import type { BrowserCommand as GenericBrowserCommand } from "../../../platform/commands";

/** What an agent control command acts on in the browser tab. */
export type ControlCommandApp = {
  /** The agent's hold on the browser, which keeps the user's edits waiting while it works. */
  control: { take: () => void; release: () => void };
};

export function defineBrowserCommand<Params extends z.ZodObject, Result extends z.ZodObject>(
  command: Omit<GenericBrowserCommand<ControlCommandApp, Params, Result>, "target">,
): GenericBrowserCommand<ControlCommandApp, Params, Result> {
  return defineGenericBrowserCommand(command);
}
