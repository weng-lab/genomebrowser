import Button from "@mui/material/Button";
import Box from "@mui/material/Box";
import TextField from "@mui/material/TextField";
import {
  usePendingSetting,
  type TrackMutationResult,
  type TrackSource,
} from "@weng-lab/genomebrowser";
import { useEffect, useRef, useState } from "react";
import { useDraftController } from "./draftInput";

/**
 * Reads a URL's file and rejects, saying why, when the track couldn't use it. What it resolves to
 * reaches `onCommit`, such as another file it found.
 */
export type TrackSettingsUrlCheck<Checked = unknown> = (
  url: string,
  options: { signal: AbortSignal },
) => Promise<Checked>;

export type TrackSettingsUrlFieldProps<Checked = unknown> = {
  /**
   * Checks a typed URL before the track takes it. With a check the field applies URLs itself, once
   * typing pauses and the check passes; without one, a Set button applies the draft as typed.
   */
  check?: TrackSettingsUrlCheck<Checked>;
  disabled?: boolean;
  label?: string;
  /** Tells the field from the form's others, for one that shares its label. The label unless given. */
  name?: string;
  /** Applies the URL. `checked` is what the check resolved to, absent for a URL it didn't read. */
  onCommit: (url: string, checked?: Checked) => TrackMutationResult;
  placeholder?: string;
  required?: boolean;
  value: string;
};

const requiredMessage = "Enter a URL.";

/** A URL input that never applies a URL as it's typed: it checks the file first, or waits for Set. */
export function TrackSettingsUrlField<Checked = unknown>({
  check,
  ...props
}: TrackSettingsUrlFieldProps<Checked>) {
  return check ? <CheckedUrlField {...props} check={check} /> : <SetUrlField {...props} />;
}

type FieldProps<Checked> = Omit<TrackSettingsUrlFieldProps<Checked>, "check">;

/** How long typing pauses before its URL is checked. */
const checkDelayMs = 500;

/** How long a check can take, as a host may accept a request and never answer it. */
const checkLimitMs = 30_000;
const tookTooLong = `The file took longer than ${checkLimitMs / 1000} seconds to check, so its host may be slow or down.`;

type UrlDraft = {
  /** The text as typed, which stays as it is once applied, so the browser can still undo it. */
  text: string;
  /** The track's URL that the text replaces. */
  base: string;
  /** The URL given to the track, until the track holds it. */
  sent?: string;
  checking?: boolean;
  error?: string;
};

/** What a check does with its field, which is another once the settings close and open again. */
type CheckedField<Checked> = {
  check: TrackSettingsUrlCheck<Checked>;
  onCommit: TrackSettingsUrlFieldProps<Checked>["onCommit"];
  setDraft: (draft: UrlDraft) => void;
  fail: (message: string) => void;
};

/** A URL the track hasn't taken: one waiting for its check, being checked, or that failed. */
type PendingCheck<Checked> = {
  draft: UrlDraft;
  field: CheckedField<Checked>;
  start: () => void;
  waiting: boolean;
  stop: () => void;
};

/**
 * Keeps the track's URL until a typed one passes its check. A check still running when the field
 * goes away, as when its pane closes, applies the URL if it passes. The field takes the check
 * over when it's back, so a URL typed then replaces the one being checked. A URL that failed is
 * there too, with why, until it's replaced or reverted.
 */
function CheckedUrlField<Checked>({
  check,
  disabled = false,
  label = "URL",
  name = label,
  onCommit,
  placeholder,
  required = false,
  value,
}: FieldProps<Checked> & { check: TrackSettingsUrlCheck<Checked> }) {
  const pending = usePendingSetting<PendingCheck<Checked>>(name);
  const [draft, setDraft] = useState(() => pending.get()?.draft);
  const input = useRef<HTMLInputElement>(null);

  if (draft) {
    if (draft.sent !== undefined && draft.sent === value) {
      setDraft({ ...draft, base: value, sent: undefined });
    } else if (draft.base !== value) {
      // The track's URL changed another way, as by Undo, which wins over the text.
      setDraft(undefined);
    }
  }

  const text = draft?.text ?? value;
  const error = draft?.error;

  useEffect(() => {
    const running = pending.get();
    if (!running) return;
    running.field = { check, onCommit, setDraft, fail: pending.fail };
    if (running.draft.base !== value) {
      running.stop();
      pending.set(undefined);
    }
  }, [check, onCommit, pending, value]);

  function stopCheck() {
    pending.get()?.stop();
    pending.set(undefined);
  }

  function edit(text: string) {
    stopCheck();
    const base = value;
    const url = text.trim();
    if (url === base) return setDraft({ text, base });
    if (required && url === "") return setDraft({ text, base, error: requiredMessage });

    const controller = new AbortController();
    const { signal } = controller;
    const fail = (error: string) => {
      next.draft = { text, base, error };
      pending.set(next);
      next.field.setDraft(next.draft);
      next.field.fail(error);
    };
    const apply = (checked?: Checked) => {
      pending.set(undefined);
      const { onCommit, setDraft } = next.field;
      setDraft({ text, base, sent: url });
      const result = onCommit(url, checked);
      if (!result.ok) fail(result.error);
    };
    const run = () => {
      if (url === "") return apply();
      next.draft = { text, base, checking: true };
      next.field.setDraft(next.draft);
      timer = setTimeout(() => {
        controller.abort();
        fail(tookTooLong);
      }, checkLimitMs);
      next.field
        .check(url, { signal })
        .then(
          (checked) => {
            if (!signal.aborted) apply(checked);
          },
          (error: unknown) => {
            if (!signal.aborted) fail(errorMessage(error));
          },
        )
        .finally(() => clearTimeout(timer));
    };
    let timer = setTimeout(() => next.start(), checkDelayMs);
    const next: PendingCheck<Checked> = {
      draft: { text, base },
      field: { check, onCommit, setDraft, fail: pending.fail },
      waiting: true,
      start() {
        if (!next.waiting) return;
        next.waiting = false;
        clearTimeout(timer);
        run();
      },
      stop() {
        clearTimeout(timer);
        controller.abort();
      },
    };
    pending.set(next);
    setDraft(next.draft);
  }

  function checkAgain() {
    edit(text);
    pending.get()?.start();
  }

  function restore() {
    stopCheck();
    setDraft(undefined);
  }

  return (
    <Box sx={{ minWidth: 0 }}>
      <TextField
        autoComplete="url"
        disabled={disabled}
        error={error !== undefined}
        fullWidth
        helperText={error ?? (draft?.checking ? "Checking the file…" : undefined)}
        inputRef={input}
        label={label}
        placeholder={placeholder}
        required={required}
        size="small"
        sx={{ minWidth: 0 }}
        slotProps={{
          htmlInput: { inputMode: "url" },
          formHelperText: { "aria-live": "polite" },
        }}
        type="url"
        value={text}
        onBlur={() => pending.get()?.start()}
        onChange={(event) => edit(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            if (error !== undefined) checkAgain();
            else pending.get()?.start();
          }
          if (event.key === "Escape" && draft && draft.text !== value) {
            event.preventDefault();
            event.stopPropagation();
            restore();
          }
        }}
      />
      {error !== undefined && !disabled && (
        <Box sx={{ display: "flex", gap: 1, mt: 0.5 }}>
          {text.trim() !== "" && (
            <Button
              aria-label={`Check ${label} again`}
              size="small"
              onClick={() => {
                checkAgain();
                input.current?.focus();
              }}
            >
              Check again
            </Button>
          )}
          <Button
            aria-label={`Revert ${label}`}
            size="small"
            onClick={() => {
              restore();
              input.current?.focus();
            }}
          >
            Revert
          </Button>
        </Box>
      )}
    </Box>
  );
}

/**
 * Forgets the URL typed in the form's field `name`, stopping its check, as when what the field is
 * for is canceled. A field that only goes away has its check go on.
 */
export function useDropUrl(name: string) {
  const pending = usePendingSetting<PendingCheck<unknown>>(name);
  return () => {
    pending.get()?.stop();
    pending.set(undefined);
  };
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : "The file couldn't be checked.";
}

/** Applies its draft only when Set is activated. */
function SetUrlField<Checked>({
  disabled = false,
  label = "URL",
  onCommit,
  placeholder,
  required = false,
  value,
}: FieldProps<Checked>) {
  const controller = useDraftController<string, string>({
    value,
    toRaw: (url) => url,
    validate: (url) =>
      required && url.trim() === ""
        ? { ok: false, error: requiredMessage }
        : { ok: true, value: url },
    isEqual: Object.is,
    onCommit,
    debounceMs: false,
  });

  return (
    <Box sx={{ display: "flex", alignItems: "flex-start", gap: 1, minWidth: 0 }}>
      <TextField
        autoComplete="url"
        disabled={disabled}
        error={controller.error !== undefined}
        fullWidth
        helperText={controller.error}
        label={label}
        placeholder={placeholder}
        required={required}
        size="small"
        sx={{ minWidth: 0 }}
        slotProps={{ htmlInput: { inputMode: "url" } }}
        type="url"
        value={controller.value}
        onChange={(event) => controller.change(event.target.value)}
        onKeyDown={(event) => {
          if (!(event.target instanceof HTMLInputElement)) return;
          if (event.key === "Enter") event.preventDefault();
          if (event.key === "Escape") controller.keyDown(event);
        }}
      />
      <Button
        aria-label={`Set ${label}`}
        disabled={disabled}
        size="small"
        variant="outlined"
        sx={{ height: 40, flexShrink: 0 }}
        onClick={() => controller.submit(controller.value)}
      >
        Set
      </Button>
    </Box>
  );
}

/** Primary URL settings are required and editable only for user-owned sources. */
export function TrackSourceUrlField({
  check,
  track,
  updateTrack,
  label,
}: {
  check: TrackSettingsUrlCheck;
  track: { config: { url: string }; source: TrackSource };
  updateTrack: (update: { config: { url: string } }) => TrackMutationResult;
  label?: string;
}) {
  return (
    <TrackSettingsUrlField
      check={check}
      label={label}
      required
      disabled={track.source === "host"}
      value={track.config.url}
      onCommit={(url) => updateTrack({ config: { url } })}
    />
  );
}
