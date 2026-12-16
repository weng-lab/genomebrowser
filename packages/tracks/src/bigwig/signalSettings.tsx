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
          range={config.yRange}
          onCommit={(yRange) => onChange({ yRange })}
        />
      </TrackSettingsSection>
      <TrackSettingsSection title="Rendering">
        <TrackSettingsFieldGrid>
          <FormControlLabel
            control={
              <Switch
                checked={config.fillWithZero ?? false}
                size="small"
                onChange={(event) => onChange({ fillWithZero: event.target.checked })}
              />
            }
            label="Fill missing values with zero"
            sx={{ m: 0, minWidth: 0 }}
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
