import type { ReadonlyTrackInstance, TrackSettingsProps } from "@weng-lab/genomebrowser";
import {
  minimumRowHeight,
  rowCountFromTrackHeight,
  trackHeightFromRowCount,
  type RowLayoutConfig,
} from "../layout/rowLayout";
import { TrackDimensionField } from "./trackDimensionField";
import { TrackRowHeightSettings } from "./trackRowHeightSettings";
import { TrackSettingsFieldRow } from "./trackSettingsFieldGrid";

export type TrackRowLayoutHeightMode = "coupled" | "row-height-only";

export type TrackRowLayoutSettingsProps<
  Config extends RowLayoutConfig,
  Item = unknown,
> = TrackSettingsProps<Config, Item> & {
  heightMode?: TrackRowLayoutHeightMode;
  getRowCount?: (track: ReadonlyTrackInstance<Config, Item>) => number | null;
};

export function TrackRowLayoutSettings<Config extends RowLayoutConfig, Item>({
  track,
  displayOptions,
  updateTrack,
  updateTracksOfType,
  heightMode = "coupled",
  getRowCount,
}: TrackRowLayoutSettingsProps<Config, Item>) {
  if (heightMode === "row-height-only") {
    return (
      <TrackRowHeightSettings
        track={track}
        displayOptions={displayOptions}
        updateTrack={updateTrack}
        updateTracksOfType={updateTracksOfType}
      />
    );
  }

  const resolveRowCount = (candidate: ReadonlyTrackInstance<Config, Item>): number | null => {
    if (!getRowCount) {
      return rowCountFromTrackHeight(candidate.base.height, candidate.config.rowHeight);
    }
    const resolved = getRowCount(candidate);
    if (resolved === null) return null;
    if (!Number.isInteger(resolved) || resolved < 1) {
      throw new RangeError("getRowCount must return a positive integer or null.");
    }
    return resolved;
  };

  const rowCount = resolveRowCount(track);
  const rowHeightField = (
    <TrackDimensionField
      label="Row height"
      min={minimumRowHeight}
      value={track.config.rowHeight}
      validate={(rowHeight) =>
        rowHeight >= minimumRowHeight
          ? undefined
          : `Enter a row height of at least ${minimumRowHeight}.`
      }
      onCommit={(rowHeight) =>
        updateTrack(
          rowCount === null
            ? { config: { rowHeight } as Partial<Config> }
            : dimensions<Config>(trackHeightFromRowCount(rowCount, rowHeight), rowHeight),
        )
      }
      onApplyToAll={(rowHeight) =>
        updateTracksOfType((candidate) => {
          const candidateRows = resolveRowCount(candidate);
          return candidateRows === null
            ? { config: { rowHeight } as Partial<Config> }
            : dimensions<Config>(trackHeightFromRowCount(candidateRows, rowHeight), rowHeight);
        })
      }
    />
  );

  if (rowCount === null) {
    return <TrackSettingsFieldRow>{rowHeightField}</TrackSettingsFieldRow>;
  }

  const minimumHeight = trackHeightFromRowCount(rowCount, minimumRowHeight);
  return (
    <TrackSettingsFieldRow>
      <TrackDimensionField
        label="Height"
        min={minimumHeight}
        value={track.base.height}
        validate={(height) =>
          height >= minimumHeight ? undefined : `Enter a height of at least ${minimumHeight}.`
        }
        onCommit={(height) => updateTrack(dimensions<Config>(height, height / rowCount))}
        onApplyToAll={(height) =>
          updateTracksOfType((candidate) => {
            const candidateRows = resolveRowCount(candidate);
            if (candidateRows === null) return {};
            return dimensions<Config>(height, height / candidateRows);
          })
        }
      />
      {rowHeightField}
    </TrackSettingsFieldRow>
  );
}

function dimensions<Config extends RowLayoutConfig>(height: number, rowHeight: number) {
  return { base: { height }, config: { rowHeight } as Partial<Config> };
}
