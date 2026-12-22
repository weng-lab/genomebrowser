import type { TrackMutationResult } from "@weng-lab/genomebrowser";
import Box from "@mui/material/Box";
import FormControlLabel from "@mui/material/FormControlLabel";
import Switch from "@mui/material/Switch";
import {
  ClampIndicatorSettings,
  TrackSettingsFieldGrid,
  TrackSettingsFullRow,
  TrackSettingsRangeFields,
  TrackSettingsSection,
} from "../shared/settings";
import type { BigWigConfig } from "./schema";

export function SignalSettings({
  config,
  onChange,
}: {
  config: BigWigConfig;
  onChange: (config: Partial<BigWigConfig>) => TrackMutationResult;
}) {
  return (
    <>
      <TrackSettingsSection title="Y-axis range">
        <TrackSettingsRangeFields
          mode="independent"
          range={config.yRange ?? config.defaultRange}
          onCommit={(yRange) => onChange({ yRange: yRange ?? (config.defaultRange && {}) })}
        />
      </TrackSettingsSection>
      <TrackSettingsSection title="Rendering">
        <TrackSettingsFieldGrid>
          <FillWithZeroSetting
            checked={config.fillWithZero}
            onChange={(fillWithZero) => onChange({ fillWithZero })}
          />
          <TrackSettingsFullRow>
            <Box sx={{ borderLeft: 2, borderColor: "divider", pl: 1 }}>
              <ClampIndicatorSettings config={config} onChange={onChange} />
            </Box>
          </TrackSettingsFullRow>
        </TrackSettingsFieldGrid>
      </TrackSettingsSection>
    </>
  );
}

export function FillWithZeroSetting({
  checked,
  onChange,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <FormControlLabel
      control={
        <Switch checked={checked} size="small" onChange={(_, checked) => onChange(checked)} />
      }
      label="Fill missing values with zero"
      sx={{ m: 0, minWidth: 0 }}
    />
  );
}
