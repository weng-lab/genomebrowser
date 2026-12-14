# TrackSettingsColorField

Edit a six-digit hexadecimal color with text input or a visual picker.

## Usage

```tsx
import {
  TrackSettingsColorField,
  type TrackSettingsColorFieldProps,
} from "@weng-lab/genomebrowser-tracks/shared";

export function FieldExample({ value, onCommit }: TrackSettingsColorFieldProps) {
  return <TrackSettingsColorField label="Signal color" value={value} onCommit={onCommit} />;
}
```

## API

| Prop       | Type                                     | Default  | Description                                                    |
| ---------- | ---------------------------------------- | -------- | -------------------------------------------------------------- |
| `label`    | `string`                                 | Required | Visible field label and the basis for picker accessible names. |
| `value`    | `string`                                 | Required | Current six-digit hexadecimal color.                           |
| `disabled` | `boolean`                                | `false`  | Disables the text field, picker, and commits.                  |
| `onCommit` | `(color: string) => TrackMutationResult` | Required | Submits a normalized `#RRGGBB` color.                          |

Manual entries must use six-digit hexadecimal `#RRGGBB` form. The component normalizes them to uppercase. The field is required and has no clear action or fallback state.

The visual picker provides a saturation and brightness area plus a hue slider.

## Commit behavior

Manual text commits on blur or Enter; Escape cancels its draft. Picker changes preview live through pointer or keyboard interaction. The component groups rapid updates into animation frames and commits the final color when the interaction ends.

The field stores the draft locally. Pass the accepted value through `value` and return `TrackMutationResult` from `onCommit`. In a module form, return core's `updateTrack` result. A successful result accepts the draft. A failed result keeps the draft and displays its error. The field does not read browser stores.

## Accessibility

The labeled text field supports keyboard entry. The swatch opens a labeled picker with keyboard-operable color and hue sliders. Opening moves focus into the popover; closing restores focus to the swatch.

## Host color control

Wrap settings forms in `TrackSettingsColorFieldProvider` to show your own color control in place of every `TrackSettingsColorField` below it, such as your app's color swatches in a settings pane. Each field renders your component with its own props instead, so the forms need no changes.

```tsx
import {
  TrackSettingsColorFieldProvider,
  type TrackSettingsColorFieldProps,
} from "@weng-lab/genomebrowser-tracks/shared";
import type { ReactNode } from "react";

function SwatchColorField({ label, value, disabled, onCommit }: TrackSettingsColorFieldProps) {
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

export function SettingsWithSwatches({ children }: { children: ReactNode }) {
  return (
    <TrackSettingsColorFieldProvider component={SwatchColorField}>
      {children}
    </TrackSettingsColorFieldProvider>
  );
}
```

| Prop        | Type                                          | Default  | Description                                                  |
| ----------- | --------------------------------------------- | -------- | ------------------------------------------------------------ |
| `component` | `ComponentType<TrackSettingsColorFieldProps>` | Required | The control each color field below renders, given its props. |
| `children`  | `ReactNode`                                   | Required | Content whose color fields show the control.                 |

`TrackSettingsColorFieldProviderProps` is this prop contract. Your control owns its look, drafts, and accessibility: keep its label visible, honor `disabled`, commit six-digit `#RRGGBB` colors, and show the error of a failed `onCommit` result. While `disabled` is `true`, `onCommit` refuses every color with an `INTERACTION_BLOCKED` result, so a control that stays open, such as a popover, cannot change a disabled setting. React context follows the browser's settings through its portals: wrap `GenomeBrowser` in the provider to change every settings form, the built-in windows included, or wrap only your own pane, such as one passed to `GenomeBrowser`'s `trackSettings.renderPane`, to change just that pane.

Return to [Area index](README.md) or [Tracks API reference](../README.md).
