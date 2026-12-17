import type { TrackSettingsProps } from "@weng-lab/genomebrowser";
import { maxDetailedRowsSchema } from "../shared/layout";
import {
  MaxRowsField,
  TrackBaseSettings,
  TrackRowHeightSettings,
  TrackSettingsFieldRow,
  TrackSettingsLayout,
  TrackSettingsSection,
  TrackSourceUrlField,
} from "../shared/settings";
import type { UcscAnnotation, UcscAnnotationConfig } from "./schema";

export function UcscAnnotationSettings(
  settings: TrackSettingsProps<UcscAnnotationConfig, UcscAnnotation>,
) {
  const { track, updateTrack } = settings;
  return (
    <TrackSettingsLayout>
      <TrackBaseSettings {...settings} showColor={track.config.dataset !== "genomicSuperDups"}>
        <TrackRowHeightSettings {...settings} />
      </TrackBaseSettings>
      <TrackSettingsSection title="Display">
        <TrackSettingsFieldRow>
          <MaxRowsField
            schema={maxDetailedRowsSchema}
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
