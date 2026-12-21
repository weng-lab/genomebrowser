import "server-only";
import type {
  AnyStateCommand,
  CommandOutcome,
  CommandResult,
  StateCommandOutcome,
} from "../../../platform/commands";
import type { SessionMutationOutcome, SessionService } from "../../sessions/server/service";
import type { SessionSnapshot } from "../../sessions/snapshot.ts";

/**
 * Execute a state agent command directly against `SessionService` using the
 * command's single shared `run` definition. Read commands read via `load`;
 * write commands persist to PostgreSQL via `mutate` and broadcast through `SessionBus`,
 * unless they leave the session unchanged, in which case nothing is saved or broadcast.
 * Once `signal` aborts, the command stops before its next load or write and
 * fails with `CANCELLED`. A command that reads from the account first gets what
 * `accountApp` builds, once, before the session loads.
 */
export async function runServerStateCommand<AccountApp = never>(
  service: SessionService,
  sessionId: string,
  command: AnyStateCommand<SessionSnapshot, AccountApp>,
  rawParams: unknown,
  signal?: AbortSignal,
  accountApp?: () => Promise<AccountApp>,
): Promise<CommandResult> {
  const parsed = command.params.safeParse(rawParams);
  if (!parsed.success) {
    return { ok: false, code: "INVALID_PARAMS", error: "Invalid command parameters" };
  }

  const run = command.run as (
    snapshot: SessionSnapshot,
    params: unknown,
    read: unknown,
  ) => StateCommandOutcome<SessionSnapshot, unknown>;

  const cancelled = { ok: false, code: "CANCELLED", error: "The command was cancelled" } as const;
  if (signal?.aborted) return cancelled;

  let read: unknown;
  if (command.read) {
    if (!accountApp) throw new Error(`${command.name} reads from the account, which wasn't given`);
    const readAccount = command.read as (
      app: AccountApp,
      params: unknown,
      signal: AbortSignal,
    ) => Promise<CommandOutcome<unknown>>;
    const outcome = await readAccount(
      await accountApp(),
      parsed.data,
      signal ?? new AbortController().signal,
    );
    if (signal?.aborted) return cancelled;
    if (!outcome.ok) return { ok: false, code: outcome.code, error: outcome.error };
    read = outcome.value;
  }
  const execute = (snapshot: SessionSnapshot, params: unknown) => run(snapshot, params, read);

  if (command.access === "read") {
    const saved = await service.load(sessionId);
    if (signal?.aborted) return cancelled;
    const outcome = execute(saved.snapshot, parsed.data);
    return outcome.ok ? ({ ok: true, value: outcome.value } as CommandResult) : outcome;
  }

  let outcome: SessionMutationOutcome<unknown>;
  try {
    outcome = await service.mutate(
      sessionId,
      (current) => {
        const result = execute(current.snapshot, parsed.data);
        if (!result.ok) return result;
        return {
          ok: true,
          name: current.name,
          snapshot: result.snapshot ?? current.snapshot,
          value: result.value,
        };
      },
      { signal },
    );
  } catch (error) {
    if (signal?.aborted && error === signal.reason) return cancelled;
    throw error;
  }
  return outcome.ok ? ({ ok: true, value: outcome.value } as CommandResult) : outcome;
}
