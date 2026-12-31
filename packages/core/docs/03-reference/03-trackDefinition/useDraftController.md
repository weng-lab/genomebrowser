# useDraftController

`useDraftController` keeps a field's typed text as a draft until it is valid and accepted, so a field can show what someone is typing, and why it can't be used yet, without changing the setting on every keystroke. [`ColorField`](ColorField.md) and the settings fields in `@weng-lab/genomebrowser-tracks` use it. Use it to build a settings field of your own that commits the same way.

## Usage

```tsx
import TextField from "@mui/material/TextField";
import { useDraftController, type DraftCommitResult } from "@weng-lab/genomebrowser";

export function LabelField({
  value,
  onCommit,
}: {
  value: string;
  onCommit: (label: string) => DraftCommitResult;
}) {
  const draft = useDraftController<string, string>({
    value,
    toRaw: (label) => label,
    validate: (text) =>
      text.trim() ? { ok: true, value: text.trim() } : { ok: false, error: "Enter a label." },
    isEqual: (left, right) => left === right,
    onCommit,
  });

  return (
    <TextField
      label="Label"
      value={draft.value}
      error={draft.error !== undefined}
      helperText={draft.error}
      onChange={(event) => draft.change(event.target.value)}
      onBlur={draft.blur}
      onKeyDown={draft.keyDown}
    />
  );
}
```

## Signature

```ts
function useDraftController<Raw, Value>(
  options: DraftControllerOptions<Raw, Value>,
): DraftController<Raw, Value>;
```

`Raw` is what the field edits, such as the text in an input. `Value` is the accepted setting it stands for, such as a number.

### DraftControllerOptions

| Option       | Type                                     | Default  | Description                                                                                       |
| ------------ | ---------------------------------------- | -------- | ------------------------------------------------------------------------------------------------- |
| `value`      | `Value`                                  | Required | The current accepted value.                                                                       |
| `toRaw`      | `(value: Value) => Raw`                  | Required | Turns an accepted value into what the field shows.                                                |
| `validate`   | `(raw: Raw) => DraftValidation<Value>`   | Required | Parses a draft, or says why it can't be used.                                                     |
| `isEqual`    | `(left: Value, right: Value) => boolean` | Required | Whether two values are the same setting. A draft equal to the accepted value commits nothing.     |
| `onCommit`   | `(value: Value) => DraftCommitResult`    | Required | Applies a valid, changed value.                                                                   |
| `debounceMs` | `number \| false`                        | `300`    | How long a valid draft waits before it commits on its own. `false` commits only on blur or Enter. |

### DraftController

| Member    | Type                                          | Description                                                                   |
| --------- | --------------------------------------------- | ----------------------------------------------------------------------------- |
| `value`   | `Raw`                                         | What the field shows: the draft while there is one, otherwise `toRaw(value)`. |
| `error`   | `string \| undefined`                         | Why the draft can't be used, from `validate` or a failed `onCommit`.          |
| `change`  | `(raw: Raw) => void`                          | Replaces the draft, and shows a validation error at once.                     |
| `blur`    | `() => void`                                  | Commits a changed draft.                                                      |
| `keyDown` | `(event: KeyboardEvent<HTMLElement>) => void` | Enter commits a changed draft. Escape returns to the accepted value.          |
| `submit`  | `(raw: Raw, options?) => DraftCommitResult`   | Replaces the draft and commits it at once, returning the result.              |

`submit` takes these options:

| Option                | Type                                  | Default            | Description                                                                          |
| --------------------- | ------------------------------------- | ------------------ | ------------------------------------------------------------------------------------ |
| `commitUnchanged`     | `boolean`                             | `false`            | Commits even when the draft equals the accepted value.                               |
| `onCommit`            | `(value: Value) => DraftCommitResult` | Options `onCommit` | Commits this draft another way.                                                      |
| `retainRejectedDraft` | `boolean`                             | `true`             | Keeps a rejected draft in the field. `false` shows the accepted value and the error. |

### DraftValidation

`{ ok: true; value: Value } | { ok: false; error: string }`: the parsed value, or why the draft can't be used.

### DraftCommitResult

`{ ok: true } | MutationFailure<string>`: accepted, or rejected with an `error` to show. Store mutation results, such as `TrackMutationResult`, are commit results. A draft that fails `validate` when it commits returns an `INVALID_VALUE` failure without calling `onCommit`.

## Behavior

Enter calls `preventDefault`, so it commits the field without submitting a surrounding form. While there is a draft or an error, Escape also calls `preventDefault` and stops propagation, so cancelling doesn't close a surrounding dialog or popover. Without one, Escape goes on as usual.

A failed commit keeps the draft and its error, even when `value` changes, until the draft is committed, cancelled, or the component remounts. Once a draft is accepted, the field shows `toRaw(value)` again as soon as `value` moves on.

Return to [Track definition](README.md) or [Core API reference](../README.md).
