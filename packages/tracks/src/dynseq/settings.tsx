import type { TrackSettingsProps } from "@weng-lab/genomebrowser";
import {
  BasePairDetailSettings,
  TrackBaseSettings,
  TrackHeightSettings,
  TrackSettingsFieldGrid,
  TrackSettingsFullRow,
  TrackSettingsLayout,
  TrackSettingsSection,
  TrackSettingsUrlField,
  TrackSourceUrlField,
} from "../shared/settings";
import { SignalSettings } from "../bigwig/signalSettings";
import { checkDynseqReference, checkDynseqScores } from "./check";
import type { DynseqItem } from "./types";
import type { DynseqConfig } from "./schema";

type Props = TrackSettingsProps<DynseqConfig, DynseqItem>;

export function DynseqSettings(settings: Props) {
  const { track, updateTrack } = settings;
  const { config } = track;
  const hosted = track.source === "host";

  return (
    <TrackSettingsLayout>
      <TrackBaseSettings {...settings}>
        <TrackHeightSettings {...settings} />
      </TrackBaseSettings>

      <BasePairDetailSettings
        unavailableReason={
          track.base.display === "dense"
            ? "Choose Full display above to show letters on this track."
            : undefined
        }
      />

      {settings.showSources !== false && (
        <TrackSettingsSection title="Sources">
          <TrackSettingsFieldGrid>
            <TrackSettingsFullRow>
              <TrackSourceUrlField
                {...settings}
                check={checkDynseqScores}
                label="Scores BigWig URL"
              />
            </TrackSettingsFullRow>
            <TrackSettingsFullRow>
              <TrackSettingsUrlField
                check={checkDynseqReference}
                label="Reference 2bit URL"
                disabled={hosted}
                required
                value={config.twoBitUrl}
                onCommit={(twoBitUrl) => updateTrack({ config: { twoBitUrl } })}
              />
            </TrackSettingsFullRow>
          </TrackSettingsFieldGrid>
        </TrackSettingsSection>
      )}

      <SignalSettings config={config} onChange={(config) => updateTrack({ config })} />
    </TrackSettingsLayout>
  );
}
