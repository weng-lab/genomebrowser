import Button from "@mui/material/Button";
import type { TrackSettingsProps } from "@weng-lab/genomebrowser";
import {
  MaxRowsField,
  TrackBaseSettings,
  TrackRowHeightSettings,
  TrackSettingsFieldRow,
  TrackSettingsLayout,
  TrackSettingsSection,
} from "../shared/settings";
import {
  problematicRegionsDefaults,
  type ProblematicRegion,
  type ProblematicRegionsConfig,
} from "./schema";

export function ProblematicRegionsSettings(
  settings: TrackSettingsProps<ProblematicRegionsConfig, ProblematicRegion>,
) {
  const { track, updateTrack } = settings;
  const { color, display, rowHeight, maxRows } = problematicRegionsDefaults;
  return (
    <TrackSettingsLayout>
      <TrackBaseSettings {...settings}>
        <TrackRowHeightSettings {...settings} />
      </TrackBaseSettings>
      <TrackSettingsSection title="Annotations">
        <TrackSettingsFieldRow>
          <MaxRowsField
            value={track.config.maxRows}
            onCommit={(maxRows) => updateTrack({ config: { maxRows } })}
          />
        </TrackSettingsFieldRow>
        <Button
          onClick={() => updateTrack({ base: { color, display }, config: { rowHeight, maxRows } })}
        >
          Restore display defaults
        </Button>
      </TrackSettingsSection>
    </TrackSettingsLayout>
  );
}
