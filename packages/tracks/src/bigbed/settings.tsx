import type { TrackSettingsProps } from "@weng-lab/genomebrowser";
import {
  TrackBaseSettings,
  TrackRowLayoutSettings,
  TrackSettingsFieldGrid,
  TrackSettingsFullRow,
  TrackSettingsLayout,
  TrackSettingsSection,
  TrackSourceUrlField,
} from "../shared/settings";
import type { BigBedRow } from "./types";
import type { BigBedConfig } from "./schema";

export function BigBedSettings<Row extends BigBedRow = BigBedRow>(
  settings: TrackSettingsProps<BigBedConfig, Row>,
) {
  return (
    <TrackSettingsLayout>
      <TrackBaseSettings {...settings}>
        <TrackRowLayoutSettings {...settings} />
      </TrackBaseSettings>
      <TrackSettingsSection title="BigBed">
        <TrackSettingsFieldGrid>
          <TrackSettingsFullRow>
            <TrackSourceUrlField {...settings} />
          </TrackSettingsFullRow>
        </TrackSettingsFieldGrid>
      </TrackSettingsSection>
    </TrackSettingsLayout>
  );
}
