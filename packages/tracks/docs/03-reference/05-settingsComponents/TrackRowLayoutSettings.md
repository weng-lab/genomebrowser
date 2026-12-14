# TrackRowLayoutSettings

Add Height and Row height fields for a module whose config includes `rowHeight`. Each edit preserves its row count, or switches to Row-height-only editing when total height is not a fixed multiple of `rowHeight`.

## Usage

```tsx
import type { TrackSettingsProps } from "@weng-lab/genomebrowser";
import type { BigBedConfig, BigBedRow } from "@weng-lab/genomebrowser-tracks/bigbed";
import { TrackBaseSettings, TrackRowLayoutSettings } from "@weng-lab/genomebrowser-tracks/shared";

function IntervalSettings(props: TrackSettingsProps<BigBedConfig, BigBedRow>) {
  return (
    <TrackBaseSettings {...props}>
      <TrackRowLayoutSettings {...props} />
    </TrackBaseSettings>
  );
}
```

## API

The generic `Config` must extend `RowLayoutConfig`.

In the default `"coupled"` mode, changing Height calculates a new row height and changing Row height calculates a new total height, submitting both together while preserving the row count. Only use `"coupled"` without `getRowCount` when every display mode sets `base.height` strictly through `useRowLayout` (`max(1, rowCount) * rowHeight`).

For tracks that can render non-row heights (density graphs, half-height `squish` rows, status lines, or empty-state messages), use [TrackRowHeightSettings](TrackRowHeightSettings.md), pass `heightMode="row-height-only"`, or supply `getRowCount` returning `null` for non-row tracks so Height edits never divide a non-row height to corrupt `config.rowHeight`.

Row height must be at least 1 pixel, so the minimum coupled total height equals the row count in pixels. Rejected edits retain their draft and show the mutation error.

Props are typed as `TrackRowLayoutSettingsProps<Config, Item>` (extending core's `TrackSettingsProps<Config, Item>`), with `TrackRowLayoutHeightMode` typing `heightMode`.

| Prop                 | Type                                                                                                               | Default     | Description                                                                                                                                 |
| -------------------- | ------------------------------------------------------------------------------------------------------------------ | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `track`              | `ReadonlyTrackInstance<Config, Item>`                                                                              | Required    | Current accepted track.                                                                                                                     |
| `displayOptions`     | `readonly string[]`                                                                                                | Required    | Part of the settings contract; unused by this section.                                                                                      |
| `updateTrack`        | `(update: TrackUpdate<Config, Item>) => TrackMutationResult`                                                       | Required    | Validates and commits an individual edit.                                                                                                   |
| `updateTracksOfType` | `(createUpdate: (track: ReadonlyTrackInstance<Config, Item>) => TrackUpdate<Config, Item>) => TrackMutationResult` | Required    | Atomically updates every track of this exact type, including the active track.                                                              |
| `heightMode`         | `TrackRowLayoutHeightMode` (`"coupled" \| "row-height-only"`)                                                      | `"coupled"` | Set `"row-height-only"` to edit only `config.rowHeight` without deriving row count from `base.height`.                                      |
| `getRowCount`        | `(track: ReadonlyTrackInstance<Config, Item>) => number \| null`                                                   | `undefined` | Explicit positive integer row count, or `null` when a track is in a non-row height mode (hides Height and skips it on Apply Height to all). |

## Accessibility

Fields have visible labels and validation errors. Dimension actions are named "Apply Height to all tracks of this type" and "Apply Row height to all tracks of this type" where present. Rows stack at narrow widths.

## Notes

See [TrackRowHeightSettings](TrackRowHeightSettings.md) for multi-mode row tracks and [Settings form layout](formLayout.md) for form composition.

Return to [Area index](README.md) or [Tracks API reference](../README.md).
