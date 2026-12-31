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

/** Only pass through validation messages explicitly marked for the agent. */
export function invalidCommandParams(error: z.ZodError): CommandFailure {
  const reason = error.issues.find(
    (issue) => issue.code === "custom" && issue.params?.reportToAgent === true,
  );
  return {
    ok: false,
    code: "INVALID_PARAMS",
    error: reason?.message ?? "Invalid command parameters",
  };
}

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
  /**
   * Whether the command removes something of the user's, such as session tracks or a collection.
   * The account's Agent removals setting decides whether it runs, and MCP clients see it as
   * destructive.
   */
  removes?: boolean;
};

/**
 * A command that operates on a snapshot. Runs on the server (with 0..N open tabs).
 */
export type StateCommand<
  Snapshot,
  Params extends z.ZodObject = z.ZodObject,
  Result extends z.ZodObject = z.ZodObject,
  AccountApp = never,
  Read = undefined,
> = CommandBase<Params, Result> & {
  target: "state";
  /** `"read"` loads without writing; `"write"` persists the updated snapshot. */
  access: "read" | "write";
  run: (
    snapshot: Snapshot,
    params: z.output<Params>,
    read: Read,
  ) => StateCommandOutcome<Snapshot, z.input<Result>>;
} & ([AccountApp] extends [never]
    ? { read?: undefined }
    : {
        /**
         * Reads what `run` needs beyond the snapshot from the caller's account, such as tracks of
         * its collections, before the session loads. It runs once, however many times a write
         * retries `run` on a newer snapshot. A failure fails the command.
         */
        read: (
          app: AccountApp,
          params: z.output<Params>,
          signal: AbortSignal,
        ) => Promise<CommandOutcome<Read>>;
      });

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
  run: (
    app: App,
    params: z.output<Params>,
    signal: AbortSignal,
  ) => CommandOutcome<z.input<Result>> | Promise<CommandOutcome<z.input<Result>>>;
};

/**
 * A command that runs on the server for the caller's account, against what the session snapshot
 * doesn't hold, such as the account's collections. It needs no tab. The server builds `App` for
 * each call, for the session the call names.
 */
export type AccountCommand<
  App,
  Params extends z.ZodObject = z.ZodObject,
  Result extends z.ZodObject = z.ZodObject,
> = CommandBase<Params, Result> & {
  target: "account";
  run: (
    app: App,
    params: z.output<Params>,
    signal: AbortSignal,
  ) => Promise<CommandOutcome<z.input<Result>>>;
};

/** A state command with erased parameter/result schemas for registries and dispatch. */
export type AnyStateCommand<Snapshot, AccountApp = never> = CommandBase & {
  target: "state";
  access: "read" | "write";
  read?: (app: AccountApp, params: never, signal: AbortSignal) => Promise<CommandOutcome<unknown>>;
  run: (snapshot: Snapshot, params: never, read: never) => StateCommandOutcome<Snapshot, unknown>;
};

/** A browser command with erased parameter/result schemas for registries and dispatch. */
export type AnyBrowserCommand<App = never> = CommandBase & {
  target: "browser";
  changesSession?: boolean;
  run: (
    app: App,
    params: never,
    signal: AbortSignal,
  ) => CommandOutcome<unknown> | Promise<CommandOutcome<unknown>>;
};

/** An account command with erased parameter/result schemas for registries and dispatch. */
export type AnyAccountCommand<App = never> = CommandBase & {
  target: "account";
  run: (app: App, params: never, signal: AbortSignal) => Promise<CommandOutcome<unknown>>;
};

/** A command with erased parameter/result schemas for registries and dispatch. */
export type AnyCommand<Snapshot, App = never, AccountApp = never> =
  | AnyStateCommand<Snapshot, AccountApp>
  | AnyBrowserCommand<App>
  | AnyAccountCommand<AccountApp>;

/**
 * Context for executing a browser-targeted command inside an attached tab.
 * `save` persists the open session's edits when a command has `changesSession: true`.
 */
export type TabCommandContext = {
  signal: AbortSignal;
  save(): Promise<{ message: string } | undefined>;
};

/**
 * Handles a subset of browser-targeted commands delivered to a tab.
 * Returns `undefined` when this runner does not own `message.name`.
 */
export type CommandRunner = (
  message: Pick<CommandMessage, "name" | "params" | "agent">,
  context: TabCommandContext,
) => Promise<CommandResult | undefined>;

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
  AccountApp = never,
  Read = undefined,
>(
  command: Omit<StateCommand<Snapshot, Params, Result, AccountApp, Read>, "target">,
): StateCommand<Snapshot, Params, Result, AccountApp, Read> {
  // TypeScript cannot narrow `read`'s conditional type while `AccountApp` is generic.
  return checked({ target: "state", ...command } as StateCommand<
    Snapshot,
    Params,
    Result,
    AccountApp,
    Read
  >);
}

export function defineBrowserCommand<App, Params extends z.ZodObject, Result extends z.ZodObject>(
  command: Omit<BrowserCommand<App, Params, Result>, "target">,
): BrowserCommand<App, Params, Result> {
  return checked({ target: "browser", ...command });
}

export function defineAccountCommand<App, Params extends z.ZodObject, Result extends z.ZodObject>(
  command: Omit<AccountCommand<App, Params, Result>, "target">,
): AccountCommand<App, Params, Result> {
  return checked({ target: "account", ...command });
}

/**
 * Validate `rawParams` and run an account command against `app`. Fails with `CANCELLED` if
 * `signal` has aborted before it starts. Once it runs, it reports what the command did even if
 * `signal` aborts meanwhile, as a change it made is saved: the app must refuse to start a change
 * once `signal` aborts, so a cancelled command is never reported done or a done one cancelled.
 */
export async function runAccountCommand<App>(
  command: AnyAccountCommand<App>,
  app: App,
  rawParams: unknown,
  signal: AbortSignal,
): Promise<CommandResult> {
  const cancelled = { ok: false, code: "CANCELLED", error: "The command was cancelled" } as const;
  if (signal.aborted) return cancelled;
  const params = command.params.safeParse(rawParams);
  if (!params.success) {
    return { ok: false, code: "INVALID_PARAMS", error: "Invalid command parameters" };
  }
  // TypeScript cannot relate a looked-up command to its own parameter schema.
  const run = command.run as (
    app: App,
    params: unknown,
    signal: AbortSignal,
  ) => Promise<CommandResult>;
  const outcome = await run(app, params.data, signal);
  return outcome.ok ? outcome : { ok: false, code: outcome.code, error: outcome.error };
}

/** `pending`'s value, or `"aborted"` once `signal` aborts first. */
function unlessAborted<A>(pending: Promise<A>, signal: AbortSignal): Promise<A | "aborted"> {
  if (signal.aborted) return Promise.resolve("aborted");
  return new Promise((resolve, reject) => {
    const abort = () => resolve("aborted");
    signal.addEventListener("abort", abort, { once: true });
    pending.then(resolve, reject).finally(() => signal.removeEventListener("abort", abort));
  });
}

/**
 * Look up `message.name` among `commands` (ignoring state commands), validate its parameters,
 * and run it against `app`. A command with `changesSession: true` succeeds only after `save`
 * persists the change. Returns `undefined` when `commands` does not own `message.name`.
 */
export async function runBrowserCommands<Snapshot, App>(
  commands: readonly AnyCommand<Snapshot, App>[],
  app: App,
  message: Pick<CommandMessage, "name" | "params" | "agent">,
  { signal, save }: TabCommandContext,
): Promise<CommandResult | undefined> {
  const command = commands.find(
    (candidate): candidate is AnyBrowserCommand<App> =>
      candidate.name === message.name && candidate.target === "browser",
  );
  if (!command) return undefined;
  const params = command.params.safeParse(message.params);
  if (!params.success) return invalidCommandParams(params.error);
  // TypeScript cannot relate a looked-up command to its own parameter schema.
  const run = command.run as (
    app: App,
    params: unknown,
    signal: AbortSignal,
  ) => CommandResult | Promise<CommandResult>;
  const outcome = await run(app, params.data, signal);
  if (!outcome.ok) return { ok: false, code: outcome.code, error: outcome.error };
  if (!command.changesSession) return outcome;
  // State commands read the saved session, so the change must be saved before the agent's next one.
  const failure = await unlessAborted(save(), signal);
  if (failure === "aborted") {
    return {
      ok: false,
      code: "CANCELLED",
      error: "The command stopped before the session saved its change",
    };
  }
  if (failure) {
    return {
      ok: false,
      code: "NOT_SAVED",
      error: `The browser made the change, but the session could not save it: ${failure.message}`,
    };
  }
  return outcome;
}

/**
 * Try each command runner in order until one handles `message.name`.
 * Returns `UNKNOWN_COMMAND` when no runner owns the command.
 */
export function composeCommandRunners(
  runners: readonly CommandRunner[],
): (
  message: Pick<CommandMessage, "name" | "params" | "agent">,
  context: TabCommandContext,
) => Promise<CommandResult> {
  return async (message, context) => {
    for (const run of runners) {
      const result = await run(message, context);
      if (result !== undefined) return result;
    }
    return { ok: false, code: "UNKNOWN_COMMAND", error: `No command ${message.name}` };
  };
}
