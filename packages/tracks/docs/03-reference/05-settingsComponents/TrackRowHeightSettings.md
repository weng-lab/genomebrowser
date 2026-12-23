# TrackRowHeightSettings

Add a Row height field for a module whose config includes `rowHeight` and whose renderer owns total track height across modes (for example, density graphs, half-height `squish` rows, or status lines).

## Usage

```tsx
import type { TrackSettingsProps } from "@weng-lab/genomebrowser";
import type { ClinGenConfig, ClinGenItem } from "@weng-lab/genomebrowser-tracks/clingen";
import { TrackBaseSettings, TrackRowHeightSettings } from "@weng-lab/genomebrowser-tracks/shared";

function MultiModeSettings(props: TrackSettingsProps<ClinGenConfig, ClinGenItem>) {
  return (
    <TrackBaseSettings {...props}>
      <TrackRowHeightSettings {...props} />
    </TrackBaseSettings>
  );
}
```

## API

The generic `Config` must extend `RowLayoutConfig`.

Edits commit `{ config: { rowHeight } }` directly without reading `track.base.height` or deriving a row count from `base.height / config.rowHeight`. Apply to all updates `config.rowHeight` on every track of this exact type.

Row height must be a finite number of at least 1 pixel. Rejected edits retain their draft and show the mutation error.

This component accepts core's `TrackSettingsProps<Config, Item>`. It has no separate exported props type.

| Prop                 | Type                                                                                                               | Default  | Description                                                                                                        |
| -------------------- | ------------------------------------------------------------------------------------------------------------------ | -------- | ------------------------------------------------------------------------------------------------------------------ |
| `track`              | `ReadonlyTrackInstance<Config, Item>`                                                                              | Required | Current accepted track.                                                                                            |
| `displayOptions`     | `readonly string[]`                                                                                                | Required | Part of the settings contract; unused by this section.                                                             |
| `updateTrack`        | `(update: TrackUpdate<Config, Item>) => TrackMutationResult`                                                       | Required | Validates and commits an individual edit.                                                                          |
| `updateTracksOfType` | `(createUpdate: (track: ReadonlyTrackInstance<Config, Item>) => TrackUpdate<Config, Item>) => TrackMutationResult` | None     | Atomically updates every track of this exact type, including the active track. Without it, Apply to all is hidden. |

## Accessibility

The field has a visible label and validation errors. The dimension action is named "Apply Row height to all tracks of this type". Rows stack at narrow widths.

## Notes

Use [TrackRowLayoutSettings](TrackRowLayoutSettings.md) only when every display mode sets `base.height` strictly as `rowCount * rowHeight`. See [Settings form layout](formLayout.md) for form composition.

Return to [Area index](README.md) or [Tracks API reference](../README.md).
