import type { TrackSettingsProps } from "@weng-lab/genomebrowser";
import type { RowLayoutConfig } from "../layout";
import { RowHeightField } from "./rowFields";
import { TrackSettingsFieldRow } from "./trackSettingsFieldGrid";

export function TrackRowHeightSettings<Config extends RowLayoutConfig, Item>({
  track,
  updateTrack,
  updateTracksOfType,
}: TrackSettingsProps<Config, Item>) {
  return (
    <TrackSettingsFieldRow>
      <RowHeightField
        value={track.config.rowHeight}
        onCommit={(rowHeight) => updateTrack({ config: { rowHeight } as Partial<Config> })}
        onApplyToAll={
          updateTracksOfType &&
          ((rowHeight) => updateTracksOfType(() => ({ config: { rowHeight } as Partial<Config> })))
        }
      />
    </TrackSettingsFieldRow>
  );
}
