import FormControlLabel from "@mui/material/FormControlLabel";
import Switch from "@mui/material/Switch";
import type { TrackMutationResult } from "@weng-lab/genomebrowser";
import type { ClampIndicatorConfig } from "../schemas";
import { TrackSettingsColorField } from "./trackSettingsColorField";
import { TrackSettingsFieldRow } from "./trackSettingsFieldGrid";

export function ClampIndicatorSettings({
  config,
  onChange,
}: {
  config: ClampIndicatorConfig;
  onChange: (patch: Partial<ClampIndicatorConfig>) => TrackMutationResult;
}) {
  const enabled = config.showClampIndicators ?? true;
  return (
    <TrackSettingsFieldRow>
      <FormControlLabel
        label="Show clamp indicators"
        sx={{ m: 0, minWidth: 0 }}
        control={
          <Switch
            size="small"
            checked={enabled}
            onChange={(_, showClampIndicators) => onChange({ showClampIndicators })}
          />
        }
      />
      <TrackSettingsColorField
        label="Clamp indicator color"
        value={config.clampIndicatorColor}
        disabled={!enabled}
        onCommit={(clampIndicatorColor) => onChange({ clampIndicatorColor })}
      />
    </TrackSettingsFieldRow>
  );
}
