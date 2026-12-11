import type { TrackSettingsProps } from "@weng-lab/genomebrowser";
import { TrackBaseSettings } from "../shared/settings/trackBaseSettings";
import { TrackRowLayoutSettings } from "../shared/settings/trackRowLayoutSettings";
import { TrackSettingsFieldRow } from "../shared/settings/trackSettingsFieldGrid";
import { TrackSettingsLayout } from "../shared/settings/trackSettingsLayout";
import { TrackSettingsNumberField } from "../shared/settings/trackSettingsNumberField";
import { TrackSettingsSection } from "../shared/settings/trackSettingsSection";
import { TrackSettingsUrlField } from "../shared/settings/trackSettingsUrlField";
import type { ClinGenItem } from "./fetch";
import { clinGenMaxRowsSchema } from "./schema";
import type { ClinGenConfig } from "./schema";

export function ClinGenSettings(settings: TrackSettingsProps<ClinGenConfig, ClinGenItem>) {
  const { track, updateTrack, displayOptions } = settings;
  return (
    <TrackSettingsLayout>
      <TrackBaseSettings track={track} updateTrack={updateTrack} displayOptions={displayOptions}>
        <TrackRowLayoutSettings {...settings} />
      </TrackBaseSettings>
      <TrackSettingsSection title="Full display">
        <TrackSettingsFieldRow>
          <TrackSettingsNumberField
            label="Maximum rows"
            inputMode="numeric"
            min={1}
            step={1}
            value={track.config.maxRows}
            validate={(value) =>
              clinGenMaxRowsSchema.safeParse(value).success
                ? undefined
                : "Enter an integer from 1 to 10000."
            }
            onCommit={(maxRows) => updateTrack({ config: { maxRows } })}
          />
        </TrackSettingsFieldRow>
      </TrackSettingsSection>
      <TrackSettingsSection title="BigBed">
        <TrackSettingsUrlField
          disabled={track.source === "host"}
          required
          value={track.config.url}
          onCommit={(url) => updateTrack({ config: { url } })}
        />
      </TrackSettingsSection>
    </TrackSettingsLayout>
  );
}
