# ColorField

Edit a six-digit hexadecimal color with text input or a visual picker. Track settings forms in `@weng-lab/genomebrowser-tracks` and `HighlightForm` in `@weng-lab/genomebrowser-ui` use it for every color, so one [`ColorFieldProvider`](#host-color-control) changes them all.

## Usage

```tsx
import { ColorField, type ColorFieldProps } from "@weng-lab/genomebrowser";

export function FieldExample({ value, onCommit }: ColorFieldProps) {
  return <ColorField label="Signal color" value={value} onCommit={onCommit} />;
}
```

## API

| Prop       | Type                                   | Default  | Description                                                    |
| ---------- | -------------------------------------- | -------- | -------------------------------------------------------------- |
| `label`    | `string`                               | Required | Visible field label and the basis for picker accessible names. |
| `value`    | `string`                               | Required | Current color, usually a six-digit `#RRGGBB` color.            |
| `disabled` | `boolean`                              | `false`  | Disables the text field, picker, and commits.                  |
| `onCommit` | `(color: string) => DraftCommitResult` | Required | Submits a normalized `#RRGGBB` color.                          |

`ColorFieldProps` is this prop contract. Manual entries must use six-digit hexadecimal `#RRGGBB` form. The component normalizes them to uppercase. The field is required and has no clear action.

A `value` in another CSS form, such as `red`, shows as text and in the swatch, and the picker opens on `#FF0000`. The next accepted entry or picker change replaces it with a `#RRGGBB` color.

The visual picker provides a saturation and brightness area plus a hue slider.

## Commit behavior

Manual text commits on blur or Enter; Escape cancels its draft. Enter does not submit a surrounding form. While the field shows an error, its input fails constraint validation with that message, so a surrounding `<form>` without `noValidate` won't submit. Picker changes preview live through pointer or keyboard interaction. The component groups rapid updates into animation frames and commits the final color when the interaction ends.

The field stores the draft locally, with [`useDraftController`](useDraftController.md). Pass the accepted value through `value` and return a [`DraftCommitResult`](useDraftController.md#draftcommitresult) from `onCommit`. In a track settings form, return the store's `updateTrack` result, a [`TrackMutationResult`](../01-browserSetup/trackStore.md#mutation-results). In a form that keeps its own state, update that state and return `{ ok: true }`. A successful result accepts the draft. A failed result keeps the draft and displays its error. The field does not read browser stores.

## Accessibility

The labeled text field supports keyboard entry. The swatch opens a labeled picker with keyboard-operable color and hue sliders. Opening moves focus into the popover; closing restores focus to the swatch.

## Host color control

Wrap forms in `ColorFieldProvider` to show your own color control in place of every `ColorField` below it, such as your app's color swatches in a settings pane. Each field renders your component with its own props instead, so the forms need no changes.

```tsx
import { ColorFieldProvider, type ColorFieldProps } from "@weng-lab/genomebrowser";
import type { ReactNode } from "react";

function SwatchColorField({ label, value, disabled, onCommit }: ColorFieldProps) {
  return (
    <label>
      {label}
      <input
        type="color"
        value={value}
        disabled={disabled}
        onChange={(event) => onCommit(event.target.value)}
      />
    </label>
  );
}

export function FormsWithSwatches({ children }: { children: ReactNode }) {
  return <ColorFieldProvider component={SwatchColorField}>{children}</ColorFieldProvider>;
}
```

| Prop        | Type                             | Default  | Description                                                  |
| ----------- | -------------------------------- | -------- | ------------------------------------------------------------ |
| `component` | `ComponentType<ColorFieldProps>` | Required | The control each color field below renders, given its props. |
| `children`  | `ReactNode`                      | Required | Content whose color fields show the control.                 |

`ColorFieldProviderProps` is this prop contract. Your control owns its look, drafts, and accessibility: keep its label visible, honor `disabled`, commit six-digit `#RRGGBB` colors, and show the error of a failed `onCommit` result. While `disabled` is `true`, `onCommit` refuses every color with an `INTERACTION_BLOCKED` result, so a control that stays open, such as a popover, cannot change a disabled setting. React context follows the browser's settings through its portals: wrap `GenomeBrowser` in the provider to change every settings form, the built-in windows included, or wrap only your own pane, such as one passed to `GenomeBrowser`'s `trackSettings.renderPane`, to change just that pane. Wrap a `HighlightForm` or `HighlightDialog` the same way.

Return to [Track definition](README.md) or [Core API reference](../README.md).
