import {
  runBrowserCommands,
  type CommandAgent,
  type CommandRunner,
} from "../../../platform/commands";
import { releaseControl, takeControl } from "./control";
import type { ControlCommandApp } from "./define";

/** Agent control commands that run in the attached browser tab. */
export const controlCommands = [takeControl, releaseControl] as const;

export type {
  CommandFailure,
  CommandOutcome,
  ControlBrowserCommand,
  ControlCommandApp,
} from "./define";

/**
 * The tab's control handle, whose operations know which agent holds it, so one
 * agent cannot give back control another holds.
 */
export type ControlTab = {
  take(agent: CommandAgent): void;
  release(agent: CommandAgent): void;
};

/**
 * Returns a `CommandRunner` that handles agent control commands (`take_control`,
 * `release_control`) for `control`, tagging each call with the message's agent.
 */
export function createControlCommandRunner(control: ControlTab): CommandRunner {
  return (message, context) => {
    const agent = message.agent ?? "external";
    const app: ControlCommandApp = {
      control: { take: () => control.take(agent), release: () => control.release(agent) },
    };
    return runBrowserCommands(controlCommands, app, message, context);
  };
}
