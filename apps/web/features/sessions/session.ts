import { Cause, Effect, Exit, Result, Schedule, Scope, Semaphore, type Fiber } from "effect";
import { createStore } from "zustand/vanilla";
import type { SessionStores } from "../browser/assemblies";
import { restore, snapshot } from "./storeSnapshot";
import { startAutosave, type Autosave, type SaveStatus } from "./autosave";
import { sessionInputSchema, type Session } from "./schema";
import type { SessionSnapshot } from "./snapshot";
import type { SessionRequestError, SessionTransport } from "./transport";

export type SessionState = {
  /** Whether saved sessions can be used. `unavailable` while listing them fails and retries. */
  status: "loading" | "ready" | "unavailable" | "signed-out";
  /** The account's saved sessions, sorted by name. */
  sessions: readonly Session[];
  /**
   * The restored session shown in the browser. Only open, create, copy, remove, removeAll, and
   * close replace it.
   */
  active:
    | {
        id: string;
        name: string;
        stores: SessionStores;
        /**
         * Aborts as soon as this session is replaced or closed, or its edits can no
         * longer be saved, or while deletion is pending. Work on its stores outside the UI, such as agent
         * commands, must stop then: its edits would not be saved.
         */
        signal: AbortSignal;
        /**
         * Save every edit made to this session so far, without waiting for the edit
         * delay, and resolve once the server has them, waiting through transient
         * failures. Resolves the failure instead once they cannot be saved. Never
         * settles while the server stays unreachable or after the session closes, so
         * callers bound it.
         */
        save(): Promise<SessionRequestError | undefined>;
      }
    | undefined;
  /** Saving of the active session's edits. */
  saveStatus: SaveStatus | undefined;
  /** The open, create, copy, remove, removeAll, or close operation in progress. They run one at a time. */
  pending:
    | {
        operation: "open" | "create" | "copy" | "remove" | "removeAll" | "close";
        id?: string;
      }
    | undefined;
  /** Why the latest operation or save failed, or did only part of its work, for display. */
  error: string | undefined;
  /**
   * The sessions `remove` or `removeAll` took away, while their deletion can still be undone.
   * They are left out of `sessions` and cannot be opened, but stay saved until `confirmDelete`
   * deletes them.
   */
  deleted: readonly { id: string; name: string }[] | undefined;
  /**
   * Restore a saved session after saving every edit to the active one. If either
   * step fails, the active session stays open with its edits. A newer request
   * to open a session supersedes an older one. When it would replace the open
   * session and the user is asked and declines, nothing changes; the same holds
   * for `create` and `copy`.
   */
  open(id: string): Promise<void>;
  /** Create a session for a supported assembly, then open it like `open`. */
  create(input: { name: string; assembly: string }): Promise<void>;
  /**
   * Save a copy of a session, named “Copy of” its name, then open the copy like `open`.
   * A copy of the active session includes its unsaved edits. When they can no longer
   * be saved to it, such as after a conflict or deletion elsewhere, they move to the copy.
   */
  copy(id: string): Promise<void>;
  /** Rename the active session. The name saves with its next autosave. */
  rename(name: string): void;
  overwrite(): Promise<void>;
  /**
   * Take a session away as `deleted`, so the deletion can be undone until `confirmDelete`.
   * The active session closes once its edits are saved. When they cannot be saved, they could
   * not be brought back, so it is deleted at once after an outstanding write finishes, with no
   * undo; if that fails, it stays open and saving. A deletion still waiting is confirmed first.
   */
  remove(id: string): Promise<void>;
  /**
   * Take every listed session away as `deleted`, like `remove`, or every one but the active
   * session, which stays open, when `keepActive` is set.
   */
  removeAll(options?: { keepActive?: boolean }): Promise<void>;
  /**
   * Bring back the `deleted` sessions. The one that was open opens again if nothing has opened
   * since.
   */
  undoDelete(): Promise<void>;
  /**
   * Delete the `deleted` sessions for good, one at a time, ending their undo. They stay left
   * out of `sessions` and cannot be opened until the server answers. Stops at the first the
   * server keeps, listing it and the rest again. It is also confirmed before another deletion,
   * before `close` runs `next`, and once the tab is hidden or closes. Resolves once every
   * deletion confirmed so far has finished.
   */
  confirmDelete(): Promise<void>;
  /**
   * Close the active session after saving every edit, or without saving when
   * `discard` is set, then run `next`, such as signing out. Nothing opens until
   * `next` settles. Resolves `"unsaved"`, without running `next`, when the
   * edits could not be saved; the session then stays open with them. Resolves
   * `"failed"` when `next` fails, which the error banner reports, or when the
   * store stops before closing finishes.
   */
  close(options?: { discard?: boolean; next?: () => void | Promise<void> }): Promise<CloseOutcome>;
  /**
   * Call `listener` whenever an agent working in the active session changes the user's
   * collections, until the returned function is called.
   */
  onCollectionsChanged(listener: () => void): () => void;
};

export type CloseOutcome = "closed" | "unsaved" | "failed";

type Active = NonNullable<SessionState["active"]>;
type Pending = NonNullable<SessionState["pending"]>;
type Current = {
  id: string;
  scope: Scope.Closeable;
  autosave: Autosave;
  /** Aborts the active session's `signal`. */
  ended: AbortController;
};
type SessionErrorBanner =
  | { tag: "none" }
  | { tag: "save"; message: string }
  | { tag: "operation"; message: string };

const idle = {
  status: "loading",
  sessions: [],
  active: undefined,
  saveStatus: undefined,
  pending: undefined,
  error: undefined,
  deleted: undefined,
} satisfies Partial<SessionState>;

const unavailable = (error: SessionRequestError) => error.code === "UNAVAILABLE";
const deletedError = "This session was deleted.";
const notAllDeleted = (keepActive: boolean) =>
  `Could not delete every ${keepActive ? "other " : ""}session. Try again.`;
/** “Copy of” a name, within the longest name sessions accept. */
const copyName = (name: string) =>
  `Copy of ${name}`.slice(0, sessionInputSchema.shape.name.maxLength ?? undefined);
const byName = (a: Session, b: Session) =>
  a.name.localeCompare(b.name) || a.createdAt.getTime() - b.createdAt.getTime();

/**
 * The saved sessions of one account and the session open in the workspace.
 * Operations report failures in `error` rather than rejecting. Nothing runs
 * until `start`, which lists sessions and returns a function that stops all
 * requests and saving and clears the state.
 */
export function createSession({
  transport,
  createStores,
  startStores,
  navigation,
  confirmReplace,
}: {
  transport: SessionTransport;
  /** Fresh stores at an assembly's defaults, or undefined when it is not supported. */
  createStores: (assembly: string) => SessionStores | undefined;
  /**
   * Fresh stores for a new session, with the tracks the account's new sessions start with and a
   * `warning` to show once it opens when some were left out, or undefined when the assembly is not
   * supported. Rejects with a message to show when it can't read those tracks, with the code
   * `UNAUTHENTICATED` once the user is signed out.
   */
  startStores: (
    assembly: string,
    signal: AbortSignal,
  ) => Promise<{ stores: SessionStores; warning?: string } | undefined>;
  /** Show the active session, or none, once an operation settles. */
  navigation: { show(id: string | undefined): void };
  /**
   * Asked whenever `open`, `create`, or `copy` would replace the open session.
   * Returns undefined to replace it at once, or resolves whether to replace it
   * once the user has chosen. Only the newest request waits for an answer: an
   * older one is dropped whatever its answer, so one choice replaces the
   * session at most once. Without it, sessions are replaced without asking.
   */
  confirmReplace?: () => Promise<boolean> | undefined;
}) {
  let scope: Scope.Closeable | undefined;
  let current: Current | undefined;
  let opening: { pending: Pending; done: Promise<void>; fiber: Fiber.Fiber<void> } | undefined;
  let listing: Fiber.Fiber<void> | undefined;
  // The one replacement waiting for the user's answer. A newer request takes its place.
  let asking: object | undefined;
  // The sessions `deleted` shows, until their deletion is confirmed or undone, which of them
  // was open, and whether the open one was kept.
  let deleting:
    | { sessions: readonly Session[]; reopen: string | undefined; keepActive: boolean }
    | undefined;
  // Sessions whose deletion was confirmed, until the server answers, with whether it was sent.
  // Like waiting ones, they are left out of the list and cannot be opened.
  const confirming = new Map<string, boolean>();
  // Settles once every deletion confirmed so far has.
  let confirmed = Promise.resolve();
  // Tracks whether the currently shown error belongs to autosave or an explicit operation.
  let errorBanner: SessionErrorBanner = { tag: "none" };
  const lock = Semaphore.makeUnsafe(1);
  const collectionsListeners = new Set<() => void>();
  const store = createStore<SessionState>()(() => ({
    ...idle,
    open,
    create,
    copy,
    rename,
    overwrite,
    remove,
    undoDelete,
    confirmDelete,
    removeAll,
    close,
    onCollectionsChanged,
  }));
  const { getState: get, setState: set } = store;

  function run(effect: Effect.Effect<void>, within = scope) {
    if (!within) return undefined;
    const fiber = Effect.runSync(Effect.forkIn(effect, within));
    const done = new Promise<void>((resolve) => {
      fiber.addObserver((exit) => {
        if (Exit.isFailure(exit) && !Cause.hasInterruptsOnly(exit.cause))
          console.error(Cause.pretty(exit.cause));
        resolve();
      });
    });
    return { fiber, done };
  }

  function setError(next: SessionErrorBanner, patch: Partial<SessionState> = {}) {
    errorBanner = next;
    set({ ...patch, error: next.tag === "none" ? undefined : next.message });
  }

  function clearSaveError() {
    if (errorBanner.tag === "save") setError({ tag: "none" });
  }

  function failed(
    error: { code?: string },
    message: string,
    source: "save" | "operation" = "operation",
  ) {
    if (error.code === "UNAUTHENTICATED") {
      setError(
        { tag: "operation", message: "Sign in to use saved sessions." },
        { status: "signed-out" },
      );
    } else {
      setError({ tag: source, message });
    }
  }

  function list() {
    listing?.interruptUnsafe();
    listing = run(
      transport.list().pipe(
        Effect.tapError((error) =>
          Effect.sync(() => unavailable(error) && set({ status: "unavailable" })),
        ),
        Effect.retry({ while: unavailable, schedule: Schedule.spaced("5 seconds") }),
        Effect.match({
          onSuccess: (sessions) => {
            set({ status: "ready" });
            showList(sessions);
          },
          onFailure: (error) => failed(error, "Could not list saved sessions."),
        }),
      ),
    )?.fiber;
  }

  /** Whether a session is being deleted, so it is as good as deleted until undone or kept. */
  function isDeleted(id: string) {
    return confirming.has(id) || !!deleting?.sessions.some((deleted) => deleted.id === id);
  }

  /**
   * Show saved sessions with the active one's name, which may not be saved yet, leaving out
   * ones being deleted.
   */
  function showList(sessions: readonly Session[]) {
    const active = get().active;
    set({
      sessions: sessions
        .filter(({ id }) => !isDeleted(id))
        .map((session) =>
          session.id === active?.id && session.name !== active.name
            ? { ...session, name: active.name }
            : session,
        )
        .sort(byName),
    });
  }

  /** Change the list locally. A read in progress may predate the change, so read again. */
  function changeList(change: (sessions: readonly Session[]) => Session[]) {
    showList(change(get().sessions));
    if (listing && !listing.pollUnsafe()) list();
  }

  /** Add or update a session the server just returned. */
  function remember(saved: Session) {
    changeList((sessions) => [...sessions.filter((session) => session.id !== saved.id), saved]);
  }

  function exclusive(pending: Pending, operation: Effect.Effect<void>) {
    return lock.withPermits(1)(
      Effect.suspend(() => {
        setError({ tag: "none" }, { pending });
        return operation;
      }).pipe(
        Effect.ensuring(
          Effect.sync(() => get().pending === pending && set({ pending: undefined })),
        ),
      ),
    );
  }

  /** Change the session whose edits save. The previous one's `signal` aborts first. */
  function setCurrent(next: Current | undefined) {
    current?.ended.abort();
    current = next;
  }

  /** After a failed or declined operation, show the session that is still open. */
  function stay() {
    if (current) navigation.show(current.id);
  }

  /**
   * Run `replace`, which opens another session in place of the open one, unless
   * `confirmReplace` asks the user and they keep the open one. While the user is
   * asked, a newer request takes over the question and this one does nothing.
   */
  function replacing(replace: () => Promise<void>): Promise<void> {
    const asked = current ? confirmReplace?.() : undefined;
    if (!asked) {
      // Replacing at once also settles an older request the user was still asked about.
      asking = undefined;
      return replace();
    }
    const request = {};
    asking = request;
    return asked.then((confirmed) => {
      if (asking !== request) return;
      asking = undefined;
      return confirmed ? replace() : stay();
    });
  }

  /**
   * Save every edit to `previous`, then end its saving with `finish`. Nothing
   * yields between the final check and `finish`, so no edit can fall between.
   * Fails, leaving it saving, when an edit cannot be saved.
   */
  const finishSaving = (previous: Current, finish: () => void) =>
    Effect.gen(function* () {
      while (true) {
        yield* previous.autosave.flush;
        // Hold writes from the final check until the stores stop saving.
        const finished = yield* Effect.uninterruptibleMask((restore) =>
          Effect.gen(function* () {
            yield* restore(previous.autosave.pause);
            if (previous.autosave.dirty()) {
              yield* previous.autosave.resume;
              return false;
            }
            finish();
            yield* Scope.close(previous.scope, Exit.void);
            return true;
          }),
        );
        if (finished) return;
      }
    });

  /** Keep the open session open after its edits could not be saved. */
  function unsaved(error: SessionRequestError) {
    failed(error, `Could not save “${get().active?.name}”. Its changes are kept here.`, "save");
    stay();
  }

  /**
   * Replace the active session once the previous one has no unsaved edits. With
   * `takeOver`, its edits move to the next session instead, which saves them, and it
   * closes without saving.
   */
  const activate = (
    { revision, ...next }: Omit<Active, "signal" | "save"> & { revision: number },
    { takeOver = false } = {},
  ) =>
    Effect.gen(function* () {
      const sessionScope = yield* Scope.fork(scope!);
      const ended = new AbortController();
      const autosave = yield* startAutosave({
        id: next.id,
        revision,
        stores: next.stores,
        transport,
        name: () => (get().active?.id === next.id ? get().active!.name : next.name),
        // Only while this instance is active: the session may be closed and reopened.
        onStatus(saveStatus, failure) {
          if (current?.scope !== sessionScope) return;
          // Clear a refused save as the next attempt starts. A failed switch or
          // close during background retries still needs its own explanation.
          const previous = get().saveStatus;
          const resumed =
            (previous === "failed" || previous === "conflict") &&
            (saveStatus === "saving" || saveStatus === "retrying");
          if (errorBanner.tag === "save" && (saveStatus === "saved" || resumed))
            return setError({ tag: "none" }, { saveStatus });
          set({ saveStatus });
          if ((saveStatus !== "failed" && saveStatus !== "conflict") || !failure) return;
          let message: string;
          if (failure.code === "NOT_FOUND")
            message = "This session was deleted elsewhere. Its changes cannot be saved.";
          else if (failure.code === "INVALID_INPUT")
            message =
              "The latest changes are too large or invalid to save. Change them to keep saving.";
          else if (failure.code === "CONFLICT")
            message =
              "Could not merge these changes after concurrent edits. Save them over the latest version, or close without saving.";
          else message = "Changes to this session can no longer be saved.";
          // Refused edits can still be saved after a further edit, and edits in
          // conflict after `overwrite`.
          if (failure.code !== "INVALID_INPUT" && failure.code !== "CONFLICT")
            current.ended.abort();
          failed(failure, message, "save");
        },
        onSaved(saved) {
          if (current?.scope === sessionScope) remember(saved);
        },
        onCollectionsChanged() {
          if (current?.scope !== sessionScope) return;
          for (const listener of [...collectionsListeners]) listener();
        },
        onRemoteRename(name) {
          const active = get().active;
          if (current?.scope !== sessionScope || !active || active.id !== next.id) return;
          set({ active: { ...active, name } });
          changeList((sessions) =>
            sessions.map((session) => (session.id === active.id ? { ...session, name } : session)),
          );
        },
      }).pipe(Scope.provide(sessionScope));
      const save = () =>
        Effect.runPromise(Effect.result(autosave.saved)).then((saved) =>
          Result.isFailure(saved) ? saved.failure : undefined,
        );
      let replaced = false;
      const replace = () => {
        replaced = true;
        setCurrent({ id: next.id, scope: sessionScope, autosave, ended });
        set({ active: { ...next, signal: ended.signal, save }, saveStatus: "saved" });
        navigation.show(next.id);
      };
      const previous = current;
      if (!previous) return replace();
      if (takeOver) {
        // Started saving, so edits made since it was created save to it. Nothing
        // yields until the stores are replaced, so no edit can fall between.
        try {
          restore(next.stores, snapshot(get().active!.stores));
        } catch {
          // Edits that cannot be serialized cannot be saved anywhere, so they stay behind.
        }
        replace();
        // Its edits are no longer the previous session's, so its failure to save them no longer applies.
        clearSaveError();
        return yield* Scope.close(previous.scope, Exit.void);
      }
      yield* finishSaving(previous, replace).pipe(
        Effect.catch((error) => Effect.sync(() => unsaved(error))),
        Effect.ensuring(
          Effect.suspend(() => (replaced ? Effect.void : Scope.close(sessionScope, Exit.void))),
        ),
      );
    });

  const load = (id: string) =>
    transport.load(id).pipe(
      Effect.retry({
        while: unavailable,
        schedule: Schedule.exponential("500 millis"),
        times: 2,
      }),
    );

  /**
   * Save every edit to the open session, then create a session from `stores` and open it.
   * `refused` describes why the server refused to create it. With `takeOver`, the open
   * session's edits move to the new one instead of saving; see `activate`.
   */
  const createAndOpen = (
    name: string,
    stores: SessionStores,
    refused: (error: SessionRequestError) => string,
    { takeOver = false } = {},
  ) =>
    Effect.gen(function* () {
      // Save the open session first, so no session is created that it would keep from opening.
      const previous = current;
      if (previous && !takeOver) {
        const saved = yield* Effect.result(previous.autosave.flush);
        if (Result.isFailure(saved)) return unsaved(saved.failure);
      }
      const created = yield* Effect.result(transport.create({ name, snapshot: snapshot(stores) }));
      if (Result.isFailure(created)) return failed(created.failure, refused(created.failure));
      remember(created.success);
      const { id, name: createdName, revision } = created.success;
      yield* activate({ id, name: createdName, revision, stores }, { takeOver });
      // An edit made while it was created could not be saved, so the previous session stays open.
      if (current === previous && previous && errorBanner.tag === "save") {
        setError({
          tag: "save",
          message: `“${createdName}” was created but not opened: “${get().active?.name}” could not be saved. Its changes are kept here.`,
        });
      }
    });

  /** Refuse to open a session being deleted, such as when history leads back to it. */
  function refuseDeleted() {
    setError({ tag: "operation", message: deletedError });
    stay();
  }

  function open(id: string): Promise<void> {
    // Before asking whether to switch, since there is nothing to switch to.
    if (isDeleted(id)) {
      refuseDeleted();
      return Promise.resolve();
    }
    // The open session, or one already opening, replaces nothing more, so it never asks.
    const replaces = current && current.id !== id && opening?.pending.id !== id;
    return replaces ? replacing(() => openNow(id)) : openNow(id);
  }

  function openNow(id: string): Promise<void> {
    if (opening?.pending.id === id) return opening.done;
    if (!opening && get().active?.id === id) return Promise.resolve();
    // The newest request wins. Saving the active session continues regardless.
    opening?.fiber.interruptUnsafe();
    const pending: Pending = { operation: "open", id };
    const operation = Effect.gen(function* () {
      // A deletion that ran while this waited, such as Delete all, may have taken it away.
      if (isDeleted(id)) return refuseDeleted();
      if (current?.id === id) return navigation.show(id);
      const loaded = yield* Effect.result(load(id));
      if (Result.isFailure(loaded)) {
        failed(
          loaded.failure,
          loaded.failure.code === "NOT_FOUND"
            ? "This session was not found. It may have been deleted."
            : "Could not open the session. Try again.",
        );
        return stay();
      }
      const { snapshot: saved, ...session } = loaded.success;
      remember(session);
      const stores = createStores(saved.browser.assembly);
      try {
        if (!stores) throw new Error(`Unsupported assembly ${saved.browser.assembly}`);
        restore(stores, saved);
      } catch {
        setError({ tag: "operation", message: "This session's saved state cannot be restored." });
        return stay();
      }
      yield* activate({ id, name: session.name, revision: session.revision, stores });
    });
    const task = run(
      exclusive(pending, operation).pipe(
        Effect.ensuring(
          Effect.sync(() => {
            if (opening?.pending === pending) opening = undefined;
          }),
        ),
      ),
    );
    if (!task) return Promise.resolve();
    opening = { pending, ...task };
    return task.done;
  }

  function create({ name, assembly }: { name: string; assembly: string }): Promise<void> {
    const operation = Effect.gen(function* () {
      const started = yield* Effect.result(
        Effect.tryPromise({
          try: (signal) => startStores(assembly, signal),
          catch: (error) => error as Error & { code?: string },
        }),
      );
      if (Result.isFailure(started)) return failed(started.failure, started.failure.message);
      if (!started.success)
        return setError({
          tag: "operation",
          message: `The ${assembly} assembly is not supported.`,
        });
      const { stores, warning } = started.success;
      yield* createAndOpen(name, stores, (error) =>
        error.code === "INVALID_INPUT"
          ? "Session names need 1 to 200 characters."
          : "Could not create the session. Try again.",
      );
      // Why it wasn't created or opened matters more.
      if (warning && errorBanner.tag === "none") setError({ tag: "operation", message: warning });
    });
    return replacing(
      () => run(exclusive({ operation: "create" }, operation))?.done ?? Promise.resolve(),
    );
  }

  function copy(id: string): Promise<void> {
    const operation = Effect.gen(function* () {
      const active = get().active;
      let source: { name: string; snapshot: SessionSnapshot };
      // Whether the active session's edits can no longer be saved, so they move to the copy.
      let takeOver = false;
      if (active && current?.id === id) {
        const saved = yield* Effect.result(current.autosave.flush);
        // While unreachable, its edits may still save, so it stays open with them.
        if (Result.isFailure(saved) && unavailable(saved.failure)) return unsaved(saved.failure);
        takeOver = Result.isFailure(saved);
        try {
          source = { name: active.name, snapshot: snapshot(active.stores) };
        } catch {
          return setError({
            tag: "operation",
            message: `“${active.name}” cannot be copied until its latest changes are valid.`,
          });
        }
      } else {
        const loaded = yield* Effect.result(load(id));
        if (Result.isFailure(loaded)) {
          const name = get().sessions.find((session) => session.id === id)?.name ?? "the session";
          return failed(
            loaded.failure,
            loaded.failure.code === "NOT_FOUND"
              ? "This session was not found. It may have been deleted."
              : `Could not copy “${name}”. Try again.`,
          );
        }
        const { snapshot: saved, ...session } = loaded.success;
        remember(session);
        source = { name: session.name, snapshot: saved };
      }
      const stores = createStores(source.snapshot.browser.assembly);
      try {
        if (!stores) throw new Error(`Unsupported assembly ${source.snapshot.browser.assembly}`);
        restore(stores, source.snapshot);
      } catch {
        return setError({
          tag: "operation",
          message: "This session's saved state cannot be copied.",
        });
      }
      yield* createAndOpen(
        copyName(source.name),
        stores,
        (error) =>
          error.code === "INVALID_INPUT"
            ? `“${source.name}” is too large to copy.`
            : `Could not copy “${source.name}”. Try again.`,
        { takeOver },
      );
    });
    return replacing(
      () => run(exclusive({ operation: "copy", id }, operation))?.done ?? Promise.resolve(),
    );
  }

  function onCollectionsChanged(listener: () => void) {
    collectionsListeners.add(listener);
    return () => {
      collectionsListeners.delete(listener);
    };
  }

  function rename(name: string): void {
    const active = get().active;
    if (!active || !current) return;
    const parsed = sessionInputSchema.shape.name.safeParse(name);
    if (!parsed.success)
      return setError({ tag: "operation", message: "Session names need 1 to 200 characters." });
    setError({ tag: "none" }, { active: { ...active, name: parsed.data } });
    changeList((sessions) =>
      sessions.map((session) =>
        session.id === active.id ? { ...session, name: parsed.data } : session,
      ),
    );
    current.autosave.renamed();
  }

  function overwrite(): Promise<void> {
    const target = current;
    if (!target) return Promise.resolve();
    const operation = target.autosave.overwrite.pipe(
      Effect.catch((error) =>
        Effect.sync(() => {
          // Other failures end saving, which the save status reports.
          if (current !== target || !unavailable(error)) return;
          setError({ tag: "save", message: "Could not reach saved sessions. Try again." });
        }),
      ),
    );
    // Closing the session interrupts it, so it cannot save a later instance.
    return run(operation, target.scope)?.done ?? Promise.resolve();
  }

  /**
   * Delete a session, closing it first when it is active. Fails, leaving it open and saving,
   * when the server keeps it.
   */
  const deleteSession = (id: string) =>
    Effect.gen(function* () {
      const target = current?.id === id ? current : undefined;
      // A write the server already accepted finishes first, so no write follows the deletion.
      if (target) yield* target.autosave.pause;
      // Stop commands before DELETE can commit, including while its response is delayed.
      const renew = target && !target.ended.signal.aborted;
      target?.ended.abort();
      const removed = yield* Effect.result(transport.remove(id));
      if (Result.isFailure(removed) && removed.failure.code !== "NOT_FOUND") {
        if (target) {
          if (renew) {
            target.ended = new AbortController();
            set({ active: { ...get().active!, signal: target.ended.signal } });
          }
          yield* target.autosave.resume;
        }
        return yield* Effect.fail(removed.failure);
      }
      changeList((sessions) => sessions.filter((session) => session.id !== id));
      if (!target) return;
      setCurrent(undefined);
      set({ active: undefined, saveStatus: undefined });
      navigation.show(undefined);
      yield* Scope.close(target.scope, Exit.void);
    });

  /**
   * Close the active session once its edits are saved, succeeding with whether it closed. It
   * stays open and saving when they cannot be saved.
   */
  const closeSaved = (target: Current) =>
    finishSaving(target, () => {
      setCurrent(undefined);
      set({ active: undefined, saveStatus: undefined });
      navigation.show(undefined);
    }).pipe(
      Effect.as(true),
      Effect.catch(() => Effect.succeed(false)),
    );

  /**
   * Take `sessions` away as `deleted`, confirming a deletion still waiting. `reopen` names the
   * one that was open. Read them once the open one's last save is acknowledged, so undoing
   * lists them as saved.
   */
  function takeAway(
    sessions: readonly Session[],
    { reopen, keepActive = false }: { reopen: string | undefined; keepActive?: boolean },
  ) {
    if (sessions.length === 0) return;
    // oxlint-disable-next-line typescript/no-floating-promises -- Session operations observe Effect failures and always resolve.
    void confirmDelete();
    const ids = new Set(sessions.map(({ id }) => id));
    deleting = { sessions, reopen, keepActive };
    set({ deleted: sessions.map(({ id, name }) => ({ id, name })) });
    changeList((listed) => listed.filter(({ id }) => !ids.has(id)));
  }

  function remove(id: string): Promise<void> {
    const name = get().sessions.find((session) => session.id === id)?.name ?? "the session";
    const operation = Effect.gen(function* () {
      const target = current?.id === id ? current : undefined;
      if (target && !(yield* closeSaved(target))) {
        // oxlint-disable-next-line typescript/no-floating-promises -- Session operations observe Effect failures and always resolve.
        void confirmDelete();
        return yield* deleteSession(id);
      }
      takeAway(
        get().sessions.filter((session) => session.id === id),
        { reopen: target?.id },
      );
    }).pipe(
      Effect.catch((error) =>
        Effect.sync(() => failed(error, `Could not delete “${name}”. Try again.`)),
      ),
    );
    return run(exclusive({ operation: "remove", id }, operation))?.done ?? Promise.resolve();
  }

  function removeAll({ keepActive = false }: { keepActive?: boolean } = {}): Promise<void> {
    const operation = Effect.gen(function* () {
      const target = keepActive ? undefined : current;
      let reopen: string | undefined;
      if (target) {
        if (yield* closeSaved(target)) reopen = target.id;
        // Its edits could not be saved, so it is deleted at once, like `remove`, before the rest.
        else yield* deleteSession(target.id);
      }
      const kept = keepActive ? current?.id : undefined;
      takeAway(
        get().sessions.filter(({ id }) => id !== kept),
        { reopen, keepActive },
      );
    }).pipe(Effect.catch((error) => Effect.sync(() => failed(error, notAllDeleted(keepActive)))));
    return run(exclusive({ operation: "removeAll" }, operation))?.done ?? Promise.resolve();
  }

  /** End the undo of the waiting deletion, returning it. */
  function takeDeletion() {
    const taken = deleting;
    deleting = undefined;
    if (taken) set({ deleted: undefined });
    return taken;
  }

  function undoDelete(): Promise<void> {
    const taken = takeDeletion();
    if (!taken) return Promise.resolve();
    const ids = new Set(taken.sessions.map(({ id }) => id));
    changeList((listed) => [...listed.filter(({ id }) => !ids.has(id)), ...taken.sessions]);
    // Such as after history led back to one of them.
    if (errorBanner.tag === "operation" && errorBanner.message === deletedError)
      setError({ tag: "none" });
    // Never in place of a session opened or opening since, such as one being created, which
    // undoing should not close.
    return taken.reopen && !current && !opening && !get().pending
      ? open(taken.reopen)
      : Promise.resolve();
  }

  /**
   * Delete a session whose deletion was confirmed, in a request that outlives the page, then
   * drop it from the list. A list read already in progress is read again, so it cannot bring
   * the session back.
   */
  const send = (id: string) =>
    Effect.suspend(() => {
      if (confirming.has(id)) confirming.set(id, true);
      return transport.remove(id, { keepalive: true });
    }).pipe(
      Effect.catch((error) => (error.code === "NOT_FOUND" ? Effect.void : Effect.fail(error))),
      Effect.tap(() =>
        Effect.sync(() => {
          confirming.delete(id);
          changeList((sessions) => sessions.filter((session) => session.id !== id));
        }),
      ),
    );

  /**
   * Confirm the waiting deletion, one session at a time, stopping at the first the server
   * keeps, which stays saved with the rest. `atOnce` sends every one together instead, for
   * when the page may be frozen or gone before the next could start.
   */
  function confirm({ atOnce = false } = {}): Promise<void> {
    const taken = takeDeletion();
    if (!taken) return confirmed;
    const { sessions, keepActive } = taken;
    for (const { id } of sessions) confirming.set(id, false);
    const sendAll = atOnce
      ? Effect.forEach(sessions, ({ id }) => Effect.result(send(id)), {
          concurrency: "unbounded",
        }).pipe(
          Effect.flatMap((results) => {
            const kept = results.find(Result.isFailure);
            return kept ? Effect.fail(kept.failure) : Effect.void;
          }),
        )
      : Effect.forEach(sessions, ({ id }) => send(id), { discard: true });
    const operation = sendAll.pipe(
      // Including ones never sent after the server kept an earlier one.
      Effect.ensuring(
        Effect.sync(() => {
          for (const { id } of sessions) confirming.delete(id);
        }),
      ),
      Effect.catch((error) =>
        Effect.sync(() => {
          // Whichever are still saved are listed again.
          list();
          failed(
            error,
            sessions.length === 1
              ? `Could not delete “${sessions[0].name}”. Try again.`
              : notAllDeleted(keepActive),
          );
        }),
      ),
    );
    const task = run(operation);
    if (task) confirmed = Promise.all([confirmed, task.done]).then(() => undefined);
    return confirmed;
  }

  function confirmDelete(): Promise<void> {
    return confirm();
  }

  /**
   * As the page is hidden or closes, confirm the waiting deletion at once, ending its undo,
   * and send the confirmed deletions not yet sent. A hidden page may be frozen or discarded
   * without closing, and meanwhile other tabs would still list and open its sessions.
   */
  function sendDeletion() {
    for (const [id, sent] of confirming) {
      if (sent) continue;
      confirming.set(id, true);
      Effect.runFork(Effect.ignore(transport.remove(id, { keepalive: true })));
    }
    // oxlint-disable-next-line typescript/no-floating-promises -- Session operations observe Effect failures and always resolve.
    void confirm({ atOnce: true });
  }

  function close({
    discard = false,
    next,
  }: { discard?: boolean; next?: () => void | Promise<void> } = {}): Promise<CloseOutcome> {
    let outcome: CloseOutcome = "failed";
    opening?.fiber.interruptUnsafe();
    const operation = Effect.gen(function* () {
      const target = current;
      const finish = () => {
        setCurrent(undefined);
        set({ active: undefined, saveStatus: undefined });
        navigation.show(undefined);
      };
      if (target && discard) {
        finish();
        yield* Scope.close(target.scope, Exit.void);
      } else if (target) {
        const saved = yield* Effect.result(finishSaving(target, finish));
        if (Result.isFailure(saved)) {
          outcome = "unsaved";
          return unsaved(saved.failure);
        }
      }
      if (!next) {
        outcome = "closed";
        return;
      }
      // Before an account change, while the account can still delete them, including
      // deletions already being sent.
      yield* Effect.promise(() => confirmDelete());
      const changed = yield* Effect.result(Effect.tryPromise(async () => next()));
      if (Result.isFailure(changed))
        return setError({ tag: "operation", message: "Could not change accounts. Try again." });
      outcome = "closed";
    });
    const task = run(exclusive({ operation: "close" }, operation));
    return task ? task.done.then(() => outcome) : Promise.resolve(outcome);
  }

  function start() {
    const lifetime = Scope.makeUnsafe();
    scope = lifetime;
    list();
    // Another tab may have changed the list.
    const refresh = () => list();
    // Saving cannot reliably finish while the tab closes, so ask the user to wait.
    const warn = (event: BeforeUnloadEvent) => {
      if (current?.autosave.dirty()) event.preventDefault();
    };
    const hidden = () => {
      if (document.visibilityState === "hidden") sendDeletion();
    };
    window.addEventListener("focus", refresh);
    window.addEventListener("beforeunload", warn);
    document.addEventListener("visibilitychange", hidden);
    // Where hiding a closing page does not report it.
    window.addEventListener("pagehide", sendDeletion);
    return () => {
      window.removeEventListener("focus", refresh);
      window.removeEventListener("beforeunload", warn);
      document.removeEventListener("visibilitychange", hidden);
      window.removeEventListener("pagehide", sendDeletion);
      // Stopping follows an account change, which may have been made elsewhere, so a waiting
      // deletion could only be sent with another account's credentials. It stays saved.
      deleting = undefined;
      setCurrent(undefined);
      scope = opening = listing = undefined;
      Effect.runFork(Scope.close(lifetime, Exit.void));
      setError({ tag: "none" }, idle);
    };
  }

  return { store, start };
}

export type SessionStore = ReturnType<typeof createSession>["store"];
