import Button from "@mui/material/Button";
import Box from "@mui/material/Box";
import TextField from "@mui/material/TextField";
import type { TrackMutationResult, TrackSource } from "@weng-lab/genomebrowser";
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

type PendingCheck = { base: string; start: () => void; waiting: boolean; stop: () => void };

/**
 * Keeps the track's URL until a typed one passes its check. A check still running when the field
 * goes away, as when its pane closes, applies the URL if it passes.
 */
function CheckedUrlField<Checked>({
  check,
  disabled = false,
  label = "URL",
  onCommit,
  placeholder,
  required = false,
  value,
}: FieldProps<Checked> & { check: TrackSettingsUrlCheck<Checked> }) {
  const [draft, setDraft] = useState<UrlDraft>();
  const input = useRef<HTMLInputElement>(null);
  const pending = useRef<PendingCheck>(undefined);
  const latest = useRef({ check, onCommit });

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
    latest.current = { check, onCommit };
    if (pending.current && pending.current.base !== value) stopCheck();
  }, [check, onCommit, value]);

  function stopCheck() {
    pending.current?.stop();
    pending.current = undefined;
  }

  function edit(text: string) {
    stopCheck();
    const base = value;
    const url = text.trim();
    if (url === base) return setDraft({ text, base });
    if (required && url === "") return setDraft({ text, base, error: requiredMessage });

    const controller = new AbortController();
    const { signal } = controller;
    const apply = (checked?: Checked) => {
      pending.current = undefined;
      setDraft({ text, base, sent: url });
      const result = latest.current.onCommit(url, checked);
      if (!result.ok) setDraft({ text, base, error: result.error });
    };
    const run = () => {
      if (url === "") return apply();
      setDraft({ text, base, checking: true });
      latest.current.check(url, { signal }).then(
        (checked) => {
          if (!signal.aborted) apply(checked);
        },
        (error: unknown) => {
          if (signal.aborted) return;
          pending.current = undefined;
          setDraft({ text, base, error: errorMessage(error) });
        },
      );
    };
    const timer = setTimeout(() => next.start(), checkDelayMs);
    const next: PendingCheck = {
      base,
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
    pending.current = next;
    setDraft({ text, base });
  }

  function checkAgain() {
    edit(text);
    pending.current?.start();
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
        onBlur={() => pending.current?.start()}
        onChange={(event) => edit(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            if (pending.current) pending.current.start();
            else if (error !== undefined) checkAgain();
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
