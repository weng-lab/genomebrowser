import type { TrackSettingsProps } from "@weng-lab/genomebrowser";
import {
  TrackBaseSettings,
  TrackHeightSettings,
  TrackSettingsFieldGrid,
  TrackSettingsFullRow,
  TrackSettingsLayout,
  TrackSettingsSection,
  TrackSourceUrlField,
} from "../shared/settings";
import { checkBigWigFiles } from "./check";
import { LayeredSignalSettings } from "./layered-settings";
import type { BigWigPoint } from "./types";
import type { BigWigConfig } from "./schema";
import { SignalSettings } from "./signalSettings";

type Props = TrackSettingsProps<BigWigConfig, BigWigPoint>;
export function BigWigSettings(settings: Props) {
  const { track, updateTrack } = settings;
  const { config } = track;
  if (config.signal) return <LayeredSignalSettings {...settings} options={config.signal} />;
  return (
    <TrackSettingsLayout>
      <TrackBaseSettings {...settings}>
        <TrackHeightSettings {...settings} />
      </TrackBaseSettings>
      {settings.showSources !== false && (
        <TrackSettingsSection title="BigWig source">
          <TrackSettingsFieldGrid>
            <TrackSettingsFullRow>
              <TrackSourceUrlField
                {...settings}
                check={(url, options) => checkBigWigFiles({ url }, options)}
              />
            </TrackSettingsFullRow>
          </TrackSettingsFieldGrid>
        </TrackSettingsSection>
      )}
      <SignalSettings config={config} onChange={(config) => updateTrack({ config })} />
    </TrackSettingsLayout>
  );
}
