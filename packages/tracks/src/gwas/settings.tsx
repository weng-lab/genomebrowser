import type { TrackSettingsProps } from "@weng-lab/genomebrowser";
import {
  MaxRowsField,
  TrackBaseSettings,
  TrackRowHeightSettings,
  TrackSettingsFieldRow,
  TrackSettingsLayout,
  TrackSettingsSection,
  TrackSourceUrlField,
} from "../shared/settings";
import type { GwasConfig, GwasAssociation } from "./schema";

export function GwasSettings(settings: TrackSettingsProps<GwasConfig, GwasAssociation>) {
  const { track, updateTrack } = settings;
  return (
    <TrackSettingsLayout>
      <TrackBaseSettings {...settings}>
        <TrackRowHeightSettings {...settings} />
      </TrackBaseSettings>
      <TrackSettingsSection title="Display">
        <TrackSettingsFieldRow>
          <MaxRowsField
            value={track.config.maxRows}
            onCommit={(maxRows) => updateTrack({ config: { maxRows } })}
          />
        </TrackSettingsFieldRow>
      </TrackSettingsSection>
      <TrackSettingsSection title="BigBed">
        <TrackSourceUrlField {...settings} />
      </TrackSettingsSection>
    </TrackSettingsLayout>
  );
}
