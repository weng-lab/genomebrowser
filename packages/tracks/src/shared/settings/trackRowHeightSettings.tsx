import type { TrackSettingsProps } from "@weng-lab/genomebrowser";
import { minimumRowHeight, type RowLayoutConfig } from "../layout/rowLayout";
import { TrackDimensionField } from "./trackDimensionField";
import { TrackSettingsFieldRow } from "./trackSettingsFieldGrid";

export function TrackRowHeightSettings<Config extends RowLayoutConfig, Item>({
  track,
  updateTrack,
  updateTracksOfType,
}: TrackSettingsProps<Config, Item>) {
  return (
    <TrackSettingsFieldRow>
      <TrackDimensionField
        label="Row height"
        min={minimumRowHeight}
        value={track.config.rowHeight}
        validate={(rowHeight) =>
          rowHeight >= minimumRowHeight
            ? undefined
            : `Enter a row height of at least ${minimumRowHeight}.`
        }
        onCommit={(rowHeight) => updateTrack({ config: { rowHeight } as Partial<Config> })}
        onApplyToAll={(rowHeight) =>
          updateTracksOfType(() => ({ config: { rowHeight } as Partial<Config> }))
        }
      />
    </TrackSettingsFieldRow>
  );
}
