import { z } from "zod";

/** Which agent sent a command: a run of the agent panel, or an agent connected another way. */
export const commandAgentSchema = z.enum(["panel", "external"]);

/** A command delivered to a tab. The tab looks up `name` and validates `params`. */
export const commandMessageSchema = z.strictObject({
  commandId: z.uuid(),
  name: z.string(),
  params: z.unknown(),
  expiresAt: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  /** Missing means `"external"`. */
  agent: commandAgentSchema.optional(),
});

/** Stops a delivered command, if it is still running, after its caller stopped waiting. */
export const commandCancelSchema = z.strictObject({ commandId: z.uuid() });

/** A command's outcome. On success, `value` matches the command's `result` schema. */
export const commandResultSchema = z.discriminatedUnion("ok", [
  z.strictObject({ ok: z.literal(true), value: z.json() }),
  z.strictObject({ ok: z.literal(false), code: z.string(), error: z.string() }),
]);

/** A tab's reply to a delivered command. */
export const commandReplySchema = z.strictObject({
  commandId: z.uuid(),
  result: commandResultSchema,
});

export type CommandAgent = z.infer<typeof commandAgentSchema>;
export type CommandMessage = z.infer<typeof commandMessageSchema>;
export type CommandResult = z.infer<typeof commandResultSchema>;
export type CommandReply = z.infer<typeof commandReplySchema>;

export type CommandFailure = { ok: false; code: string; error: string };
export type CommandOutcome<Value> = { ok: true; value: Value } | CommandFailure;
export type StateCommandOutcome<Snapshot, Value> =
  | { ok: true; value: Value; snapshot?: Snapshot }
  | CommandFailure;

export type CommandBase<
  Params extends z.ZodObject = z.ZodObject,
  Result extends z.ZodObject = z.ZodObject,
> = {
  /** Tool name, in snake_case. */
  name: string;
  /** Shown to agents. Say what the command does and how to fill in its parameters. */
  description: string;
  params: Params;
  result: Result;
  /**
   * How long the tab may take to reply, in milliseconds, when five seconds is not enough. At most
   * `longestCommandMs`.
   */
  timeoutMs?: number;
};

/**
 * A command that operates purely on a snapshot. Runs on the server (with 0..N open tabs).
 */
export type StateCommand<
  Snapshot,
  Params extends z.ZodObject = z.ZodObject,
  Result extends z.ZodObject = z.ZodObject,
> = CommandBase<Params, Result> & {
  target: "state";
  /** `"read"` loads without writing; `"write"` persists the updated snapshot. */
  access: "read" | "write";
  run(snapshot: Snapshot, params: z.output<Params>): StateCommandOutcome<Snapshot, z.input<Result>>;
};

/**
 * A command that requires browser DOM/CORS access and relays to an attached browser tab.
 */
export type BrowserCommand<
  App,
  Params extends z.ZodObject = z.ZodObject,
  Result extends z.ZodObject = z.ZodObject,
> = CommandBase<Params, Result> & {
  target: "browser";
  /**
   * Whether a success changes the open session. Its reply then waits until the
   * session has saved the change, so state commands that follow see it.
   */
  changesSession?: boolean;
  run(
    app: App,
    params: z.output<Params>,
    signal: AbortSignal,
  ): CommandOutcome<z.input<Result>> | Promise<CommandOutcome<z.input<Result>>>;
};

export type Command<
  Snapshot,
  App,
  Params extends z.ZodObject = z.ZodObject,
  Result extends z.ZodObject = z.ZodObject,
> = StateCommand<Snapshot, Params, Result> | BrowserCommand<App, Params, Result>;

/**
 * The longest a command may wait for its tab: under the MCP SDKs' default 60-second request
 * timeout and the MCP route's `maxDuration` of 60 seconds.
 */
export const longestCommandMs = 55_000;

function checked<C extends CommandBase>(command: C): C {
  if ("sessionId" in command.params.shape) {
    throw new Error(`${command.name} must not declare sessionId; the MCP tool adds it`);
  }
  if (command.timeoutMs !== undefined && command.timeoutMs > longestCommandMs) {
    throw new Error(`${command.name} may wait at most ${longestCommandMs} ms for its tab`);
  }
  return command;
}

export function defineStateCommand<
  Snapshot,
  Params extends z.ZodObject,
  Result extends z.ZodObject,
>(
  command: Omit<StateCommand<Snapshot, Params, Result>, "target">,
): StateCommand<Snapshot, Params, Result> {
  return checked({ target: "state", ...command });
}

export function defineBrowserCommand<App, Params extends z.ZodObject, Result extends z.ZodObject>(
  command: Omit<BrowserCommand<App, Params, Result>, "target">,
): BrowserCommand<App, Params, Result> {
  return checked({ target: "browser", ...command });
}
