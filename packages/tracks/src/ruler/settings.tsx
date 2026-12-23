import Box from "@mui/material/Box";
import Switch from "@mui/material/Switch";
import FormControlLabel from "@mui/material/FormControlLabel";
import Typography from "@mui/material/Typography";
import type { TrackSettingsProps } from "@weng-lab/genomebrowser";
import { checkTwoBitFile } from "../shared/fileChecks";
import {
  BasePairDetailSettings,
  TrackBaseSettings,
  TrackHeightSettings,
  TrackSettingsColorField,
  TrackSettingsLayout,
  TrackSettingsSection,
  TrackSettingsUrlField,
} from "../shared/settings";
import type { RulerConfig } from "./schema";

const sequenceFile = { field: "sequenceUrl", name: "2bit reference" };

export function RulerSettings(settings: TrackSettingsProps<RulerConfig>) {
  const { track, updateTrack } = settings;
  return (
    <TrackSettingsLayout>
      <TrackBaseSettings {...settings}>
        <TrackHeightSettings {...settings} />
      </TrackBaseSettings>
      <BasePairDetailSettings
        unavailableReason={
          !track.config.sequenceUrl
            ? "Add a reference 2bit URL below to show bases on this ruler."
            : undefined
        }
      />

      {settings.showSources !== false && (
        <TrackSettingsSection title="Reference source">
          <TrackSettingsUrlField
            check={(url, { signal }) => checkTwoBitFile(sequenceFile, url, signal)}
            label="2bit URL"
            value={track.config.sequenceUrl ?? ""}
            disabled={track.source === "host"}
            onCommit={(value) => updateTrack({ config: { sequenceUrl: value || undefined } })}
          />
        </TrackSettingsSection>
      )}
      <TrackSettingsSection title="Sequence appearance">
        <TrackSettingsColorField
          label="Sequence highlight color"
          value={track.config.sequenceHighlightColor}
          onCommit={(value) => updateTrack({ config: { sequenceHighlightColor: value } })}
        />
        <Box>
          <FormControlLabel
            sx={{ m: 0, minWidth: 0 }}
            control={
              <Switch
                size="small"
                checked={track.config.distinguishMaskedBases}
                onChange={(_, checked) =>
                  updateTrack({ config: { distinguishMaskedBases: checked } })
                }
              />
            }
            label="Distinguish masked bases"
          />
          <Typography variant="caption" color="text.secondary" sx={{ display: "block", ml: 1 }}>
            Show soft-masked regions in lowercase.
          </Typography>
        </Box>
      </TrackSettingsSection>
    </TrackSettingsLayout>
  );
}
