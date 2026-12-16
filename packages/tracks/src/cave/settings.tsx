import type { TrackSettingsProps } from "@weng-lab/genomebrowser";
import {
  TrackBaseSettings,
  TrackHeightSettings,
  TrackSettingsColorField,
  TrackSettingsFieldRow,
  TrackSettingsLayout,
  TrackSettingsSection,
  TrackSettingsSelectField,
} from "../shared/settings";
import type { CaveTooltipItem } from "./types";
import { configSchema } from "./schema";
import type { CaveAge, CaveConfig } from "./schema";

const ageLabels: Record<CaveAge, string> = {
  Infancy: "Infancy",
  Early_Childhood: "Early childhood",
  Late_Childhood: "Late childhood",
  Adolescence: "Adolescence",
  Early_Adulthood: "Early adulthood",
  Adulthood: "Adulthood",
};

type CaveSettingsProps = TrackSettingsProps<CaveConfig, CaveTooltipItem>;

export function CaveSettings(settings: CaveSettingsProps) {
  const { track, updateTrack } = settings;
  return (
    <TrackSettingsLayout>
      <TrackBaseSettings {...settings}>
        <TrackHeightSettings {...settings} />
      </TrackBaseSettings>
      <CaveDatasetSettings config={track.config} updateTrack={updateTrack} />
      <CaveColorSettings config={track.config} updateTrack={updateTrack} />
    </TrackSettingsLayout>
  );
}

function CaveDatasetSettings({
  config,
  updateTrack,
}: {
  config: Readonly<CaveConfig>;
  updateTrack: CaveSettingsProps["updateTrack"];
}) {
  return (
    <TrackSettingsSection title="CAVE dataset">
      <TrackSettingsFieldRow>
        <TrackSettingsSelectField
          label="Neurotransmitter"
          value={config.neurotransmitter}
          options={configSchema.shape.neurotransmitter.options}
          onChange={(neurotransmitter) => updateTrack({ config: { neurotransmitter } })}
        />
        <TrackSettingsSelectField
          label="Age"
          value={config.age}
          options={configSchema.shape.age.options}
          labels={ageLabels}
          onChange={(age) => updateTrack({ config: { age } })}
        />
      </TrackSettingsFieldRow>
    </TrackSettingsSection>
  );
}

function CaveColorSettings({
  config,
  updateTrack,
}: {
  config: Readonly<CaveConfig>;
  updateTrack: CaveSettingsProps["updateTrack"];
}) {
  return (
    <TrackSettingsSection title="Signal colors">
      <TrackSettingsFieldRow>
        <TrackSettingsColorField
          label="Top color"
          value={config.topColor}
          onCommit={(topColor) => updateTrack({ config: { topColor } })}
        />
        <TrackSettingsColorField
          label="Bottom color"
          value={config.bottomColor}
          onCommit={(bottomColor) => updateTrack({ config: { bottomColor } })}
        />
      </TrackSettingsFieldRow>
    </TrackSettingsSection>
  );
}
