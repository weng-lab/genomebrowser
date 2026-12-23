# TrackSettingsUrlField

Edit a source URL. With a `check`, the field reads the file first and applies only a URL that passes. Without one, a **Set** button applies the draft.

## Usage

```tsx
import type { TrackSettingsProps } from "@weng-lab/genomebrowser";
import { checkBigWigFiles, type BigWigConfig } from "@weng-lab/genomebrowser-tracks/bigwig";
import { TrackSettingsUrlField, type SignalPoint } from "@weng-lab/genomebrowser-tracks/shared";

export function SourceField({ track, updateTrack }: TrackSettingsProps<BigWigConfig, SignalPoint>) {
  return (
    <TrackSettingsUrlField
      label="Source URL"
      required
      value={track.config.url}
      check={(url, options) => checkBigWigFiles({ url }, options)}
      onCommit={(url) => updateTrack({ config: { url } })}
    />
  );
}
```

## API

| Prop          | Type                                                      | Default  | Description                                                                                                           |
| ------------- | --------------------------------------------------------- | -------- | --------------------------------------------------------------------------------------------------------------------- |
| `check`       | `TrackSettingsUrlCheck<Checked>`                          | None     | Reads the URL's file. The field applies the URL if the promise resolves, and shows the error's message if it rejects. |
| `disabled`    | `boolean`                                                 | `false`  | Disables editing and commit interactions.                                                                             |
| `label`       | `string`                                                  | `"URL"`  | Visible MUI field label and accessible name.                                                                          |
| `name`        | `string`                                                  | `label`  | Tells the field from others of the form that share its label, such as one per dataset.                                |
| `onCommit`    | `(url: string, checked?: Checked) => TrackMutationResult` | Required | Applies the URL. `checked` is what `check` resolved to; it is absent for a cleared URL, and without a `check`.        |
| `placeholder` | `string`                                                  | None     | Example or hint shown when the draft is empty.                                                                        |
| `required`    | `boolean`                                                 | `false`  | Rejects a blank or whitespace-only URL when enabled.                                                                  |
| `value`       | `string`                                                  | Required | Current accepted URL string.                                                                                          |

`TrackSettingsUrlCheck<Checked = unknown>` is `(url: string, options: { signal: AbortSignal }) => Promise<Checked>`. It receives the URL without surrounding spaces. The signal aborts when the text or the track's URL changes, or when the check takes longer than 30 seconds.

## With a check

The field checks half a second after typing pauses, or at once on Enter or when it loses focus. Until the check passes, the track keeps its URL. A file that fails, or takes longer than 30 seconds to check, shows why under the field, with **Check again** and **Revert**. Escape also reverts. Clearing an optional URL applies without a check.

Text stays as typed once it applies, so the browser's own undo keeps working in the field. If `value` changes another way, the field shows the new value and drops the draft. A check still running when the field unmounts, as when its settings close, applies the URL if it passes. When the settings open again first, the field shows the URL being checked, and a URL typed then replaces it. A URL that failed is there too, with why, until it is replaced or reverted, or `value` changes. Outside a browser, both take core's [TrackSettingsScope](https://github.com/weng-lab/genomebrowser/blob/main/packages/core/docs/03-reference/03-trackDefinition/trackSettings.md#work-that-outlives-the-form) around the form, whose `onFailure` also reports a URL that fails after the field unmounts.

Every first-party form checks its files this way. The checks read the URL directly, so they require an absolute HTTP(S) URL even where a custom `fetch` could resolve another kind.

## Without a check

Activate **Set** to apply a changed URL. Typing, blur, and Enter in the input do not commit. Escape cancels the draft. Apart from rejecting a blank required value, the field does not validate the URL.

## Commit behavior

The field stores the draft locally. Pass the accepted value through `value` and return `TrackMutationResult` from `onCommit`. In a module form, return core's `updateTrack` result. A successful result accepts the draft. A failed result keeps the draft and displays its error. The field does not read browser stores.

## Accessibility

The input has a visible label, and the state of a check is announced politely. The buttons are named `Check ${label} again` and `Revert ${label}`, or `Set ${label}` without a check. `disabled` disables the input and hides or disables its buttons.

Return to [Area index](README.md) or [Tracks API reference](../README.md).
