# TrackSettingsColorField

> **Deprecated.** Use core's [`ColorField`](https://github.com/weng-lab/genomebrowser/blob/main/packages/core/docs/03-reference/03-trackDefinition/ColorField.md) and [`ColorFieldProvider`](https://github.com/weng-lab/genomebrowser/blob/main/packages/core/docs/03-reference/03-trackDefinition/ColorField.md#host-color-control) from `@weng-lab/genomebrowser`. These names will be removed in the next major version.

`TrackSettingsColorField` renders core's `ColorField`, which track settings forms use for every color. `TrackSettingsColorFieldProvider` is core's `ColorFieldProvider`, so it also changes the color field of `HighlightForm` in `@weng-lab/genomebrowser-ui`.

To migrate, import the core names instead:

| Deprecated (`/shared`)                 | Core (`@weng-lab/genomebrowser`) |
| -------------------------------------- | -------------------------------- |
| `TrackSettingsColorField`              | `ColorField`                     |
| `TrackSettingsColorFieldProps`         | `ColorFieldProps`                |
| `TrackSettingsColorFieldProvider`      | `ColorFieldProvider`             |
| `TrackSettingsColorFieldProviderProps` | `ColorFieldProviderProps`        |

The deprecated props type `onCommit` with `(color: string) => TrackMutationResult`. Core's `ColorFieldProps` types it with `DraftCommitResult`, any `MutationFailure` code, because the highlight form uses the field too. Code that reads `onCommit`'s failure `code` as a `TrackMutationErrorCode` needs to widen it.

Return to [Area index](README.md) or [Tracks API reference](../README.md).
