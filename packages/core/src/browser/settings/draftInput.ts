import type { MutationFailure } from "../../mutation";
import { useEffect, useEffectEvent, useState, type KeyboardEvent } from "react";

/** What committing a draft returns: accepted, or rejected with an error to show. */
export type DraftCommitResult = { ok: true } | MutationFailure<string>;

const defaultDebounceMs = 300;

export type DraftValidation<Value> = { ok: true; value: Value } | { ok: false; error: string };

export type DraftControllerOptions<Raw, Value> = {
  value: Value;
  toRaw: (value: Value) => Raw;
  validate: (raw: Raw) => DraftValidation<Value>;
  isEqual: (left: Value, right: Value) => boolean;
  onCommit: (value: Value) => DraftCommitResult;
  debounceMs?: number | false;
};

export type DraftController<Raw, Value> = {
  value: Raw;
  error: string | undefined;
  change: (value: Raw) => void;
  blur: () => void;
  keyDown: (event: KeyboardEvent<HTMLElement>) => void;
  submit: (
    value: Raw,
    options?: {
      commitUnchanged?: boolean;
      onCommit?: (value: Value) => DraftCommitResult;
      retainRejectedDraft?: boolean;
    },
  ) => DraftCommitResult;
};

type DraftState<Raw, Value> = {
  raw: Raw;
  baseline: Value;
  externalValue: Value;
  dirty: boolean;
  error?: string;
  revision: number;
  pendingRevision?: number;
};

/** Owns raw editable text until a validated update is accepted or cancelled. */
export function useDraftController<Raw, Value>(
  options: DraftControllerOptions<Raw, Value>,
): DraftController<Raw, Value> {
  const [draft, setDraft] = useState<DraftState<Raw, Value>>();

  // A settled draft shows only until the value moves on. Kept, it would show again once the value
  // went back to what it was, as an undo of the change does.
  if (draft && !draft.dirty && !options.isEqual(draft.externalValue, options.value))
    setDraft(undefined);

  const currentBaseline = (currentDraft: DraftState<Raw, Value> | undefined) => {
    if (currentDraft !== undefined && options.isEqual(currentDraft.externalValue, options.value)) {
      return currentDraft.baseline;
    }
    return options.value;
  };

  const makeDraft = (raw: Raw) => {
    const revision = (draft?.revision ?? 0) + 1;
    const baseline = currentBaseline(draft);
    const validation = options.validate(raw);
    const pendingRevision =
      validation.ok && !options.isEqual(validation.value, baseline) ? revision : undefined;

    return {
      raw,
      baseline,
      externalValue: options.value,
      dirty: true,
      error: validation.ok ? undefined : validation.error,
      revision,
      pendingRevision,
    } satisfies DraftState<Raw, Value>;
  };

  const attemptCommit = (
    currentDraft: DraftState<Raw, Value>,
    submitOptions?: {
      commitUnchanged?: boolean;
      onCommit?: (value: Value) => DraftCommitResult;
      retainRejectedDraft?: boolean;
    },
  ) => {
    const validation = options.validate(currentDraft.raw);
    if (!validation.ok) {
      setDraft({ ...currentDraft, error: validation.error, pendingRevision: undefined });
      return {
        ok: false,
        code: "INVALID_VALUE",
        error: validation.error,
      } satisfies DraftCommitResult;
    }

    const baseline = currentBaseline(currentDraft);
    if (options.isEqual(validation.value, baseline) && !submitOptions?.commitUnchanged) {
      if (options.isEqual(baseline, options.value)) {
        setDraft(undefined);
      } else {
        setDraft({
          raw: options.toRaw(baseline),
          baseline,
          externalValue: options.value,
          dirty: false,
          revision: currentDraft.revision,
        });
      }
      return { ok: true } satisfies DraftCommitResult;
    }

    const result = (submitOptions?.onCommit ?? options.onCommit)(validation.value);
    if (!result.ok) {
      setDraft(
        (submitOptions?.retainRejectedDraft ?? true)
          ? { ...currentDraft, error: result.error, pendingRevision: undefined }
          : {
              raw: options.toRaw(baseline),
              baseline,
              externalValue: options.value,
              dirty: false,
              error: result.error,
              revision: currentDraft.revision,
            },
      );
      return result;
    }

    setDraft({
      raw: options.toRaw(validation.value),
      baseline: validation.value,
      externalValue: options.value,
      dirty: false,
      revision: currentDraft.revision,
    });
    return result;
  };

  const commitAfterDelay = useEffectEvent((revision: number) => {
    if (draft?.dirty && draft.pendingRevision === revision) attemptCommit(draft);
  });

  const pendingRevision = draft?.pendingRevision;
  const debounceMs = options.debounceMs ?? defaultDebounceMs;
  useEffect(() => {
    if (pendingRevision === undefined || debounceMs === false) return;

    const timer = setTimeout(() => commitAfterDelay(pendingRevision), debounceMs);
    return () => clearTimeout(timer);
  }, [debounceMs, pendingRevision]);

  const change = (raw: Raw) => setDraft(makeDraft(raw));

  const flush = () => {
    if (draft?.dirty) attemptCommit(draft);
  };

  const submit = (
    raw: Raw,
    submitOptions?: {
      commitUnchanged?: boolean;
      onCommit?: (value: Value) => DraftCommitResult;
      retainRejectedDraft?: boolean;
    },
  ) => {
    const nextDraft = makeDraft(raw);
    setDraft(nextDraft);
    return attemptCommit(nextDraft, submitOptions);
  };

  const cancel = () => {
    if (draft === undefined) return;

    const baseline = currentBaseline(draft);
    if (options.isEqual(baseline, options.value)) {
      setDraft(undefined);
    } else {
      setDraft({
        raw: options.toRaw(baseline),
        baseline,
        externalValue: options.value,
        dirty: false,
        revision: draft.revision,
      });
    }
  };

  const keyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key === "Enter") {
      event.preventDefault();
      flush();
    }

    // Escape belongs to the field only while it has a draft or error to clear. Otherwise it goes
    // on, so it can close the dialog or popover around the field.
    if (event.key === "Escape" && (draft?.dirty || draft?.error !== undefined)) {
      event.preventDefault();
      event.stopPropagation();
      cancel();
    }
  };

  return {
    value: draft === undefined ? options.toRaw(options.value) : draft.raw,
    error: draft?.error,
    change,
    blur: flush,
    keyDown,
    submit,
  };
}
