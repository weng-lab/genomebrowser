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
import type { SignalPoint } from "../shared/signal";
import type { BigWigConfig } from "./schema";
import { SignalSettings } from "./signalSettings";

type Props = TrackSettingsProps<BigWigConfig, SignalPoint>;
export function BigWigSettings(settings: Props) {
  const { track, updateTrack } = settings;
  const { config } = track;
  return (
    <TrackSettingsLayout>
      <TrackBaseSettings {...settings}>
        <TrackHeightSettings {...settings} />
      </TrackBaseSettings>
      <TrackSettingsSection title="BigWig source">
        <TrackSettingsFieldGrid>
          <TrackSettingsFullRow>
            <TrackSourceUrlField {...settings} />
          </TrackSettingsFullRow>
        </TrackSettingsFieldGrid>
      </TrackSettingsSection>
      <SignalSettings config={config} onChange={(config) => updateTrack({ config })} />
    </TrackSettingsLayout>
  );
}
