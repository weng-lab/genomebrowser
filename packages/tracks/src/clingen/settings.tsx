import type { TrackSettingsProps } from "@weng-lab/genomebrowser";
import { checkBigBedLayout } from "../shared/bigBedFileChecks";
import {
  MaxRowsField,
  TrackBaseSettings,
  TrackRowHeightSettings,
  TrackSettingsFieldRow,
  TrackSettingsLayout,
  TrackSettingsSection,
  TrackSourceUrlField,
} from "../shared/settings";
import { checkClinGenLayout, type ClinGenItem } from "./fetch";
import type { ClinGenConfig } from "./schema";

export function ClinGenSettings(settings: TrackSettingsProps<ClinGenConfig, ClinGenItem>) {
  const { track, updateTrack } = settings;
  return (
    <TrackSettingsLayout>
      <TrackBaseSettings {...settings}>
        <TrackRowHeightSettings {...settings} />
      </TrackBaseSettings>
      <TrackSettingsSection title="Full display">
        <TrackSettingsFieldRow>
          <MaxRowsField
            inputMode="numeric"
            step={1}
            value={track.config.maxRows}
            onCommit={(maxRows) => updateTrack({ config: { maxRows } })}
          />
        </TrackSettingsFieldRow>
      </TrackSettingsSection>
      {settings.showSources !== false && (
        <TrackSettingsSection title="BigBed">
          <TrackSourceUrlField
            {...settings}
            check={(url, options) =>
              checkBigBedLayout(
                url,
                (metadata) => checkClinGenLayout(metadata, track.config.dataset),
                options,
              )
            }
          />
        </TrackSettingsSection>
      )}
    </TrackSettingsLayout>
  );
}
