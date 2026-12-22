import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Checkbox from "@mui/material/Checkbox";
import FormControlLabel from "@mui/material/FormControlLabel";
import Switch from "@mui/material/Switch";
import Typography from "@mui/material/Typography";
import type { TrackSettingsProps } from "@weng-lab/genomebrowser";
import {
  TrackBaseSettings,
  TrackHeightSettings,
  TrackSettingsFieldRow,
  TrackSettingsLayout,
  TrackSettingsNumberField,
  TrackSettingsRangeFields,
  TrackSettingsSection,
  TrackSettingsSelectField,
} from "../shared/settings";
import {
  graphTypes,
  selectedSignalSources,
  seriesLabel,
  windows,
  type SignalConfig,
} from "./schema";
import type { SignalHover } from "./render";

type Props = TrackSettingsProps<SignalConfig, SignalHover>;

function SourcesSettings({ track: { config }, updateTrack }: Props) {
  const selected = new Set(selectedSignalSources(config).map(({ id }) => id));
  const setSelection = (values: ReadonlySet<string>) =>
    updateTrack({
      config: {
        selectedSources: config.sources.filter(({ id }) => values.has(id)).map(({ id }) => id),
      },
    });

  return (
    <TrackSettingsSection title="Organ signals">
      <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 1 }}>
        <Typography variant="body2" color="text.secondary">
          {selected.size} selected
        </Typography>
        <Button
          size="small"
          onClick={() =>
            updateTrack({ config: { selectedSources: config.sources.map(({ id }) => id) } })
          }
        >
          Select all
        </Button>
        <Button size="small" onClick={() => updateTrack({ config: { selectedSources: [] } })}>
          Clear selection
        </Button>
      </Box>
      <Box sx={{ display: "grid", maxHeight: 280, overflowY: "auto", pl: 1 }}>
        {config.sources.map((source) => (
          <FormControlLabel
            key={source.id}
            sx={{ alignItems: "center" }}
            control={
              <Checkbox
                size="small"
                checked={selected.has(source.id)}
                onChange={(_, checked) => {
                  const next = new Set(selected);
                  if (checked) next.add(source.id);
                  else next.delete(source.id);
                  setSelection(next);
                }}
              />
            }
            label={
              <Box component="span" sx={{ display: "inline-flex", alignItems: "center", gap: 1 }}>
                <Box
                  component="span"
                  sx={{
                    width: 10,
                    height: 10,
                    borderRadius: 0.5,
                    bgcolor: source.color,
                    flexShrink: 0,
                  }}
                />
                <Typography component="span" variant="body2">
                  {seriesLabel(source)}
                </Typography>
              </Box>
            }
          />
        ))}
      </Box>
    </TrackSettingsSection>
  );
}

export function SignalSettings(settings: Props) {
  const {
    track: { config },
    updateTrack,
  } = settings;
  return (
    <TrackSettingsLayout>
      <TrackBaseSettings {...settings} showColor={config.sources.length === 1}>
        <TrackHeightSettings {...settings} />
      </TrackBaseSettings>
      {config.sources.length > 1 && <SourcesSettings {...settings} />}
      <TrackSettingsSection title="Y-axis range">
        <TrackSettingsRangeFields
          mode="independent"
          range={config.yRange ?? config.defaultRange}
          onCommit={(yRange) => updateTrack({ config: { yRange: yRange ?? {} } })}
        />
      </TrackSettingsSection>
      <TrackSettingsSection title="Rendering">
        <TrackSettingsFieldRow>
          <TrackSettingsSelectField
            label="Graph type"
            value={config.graphType}
            options={graphTypes}
            labels={{ bar: "Bar", points: "Points" }}
            onChange={(graphType) => updateTrack({ config: { graphType } })}
          />
          <TrackSettingsSelectField
            label="Windowing function"
            value={config.windowing}
            options={windows}
            labels={{ mean: "Mean", max: "Maximum", min: "Minimum", extrema: "Min–max" }}
            onChange={(windowing) => updateTrack({ config: { windowing } })}
          />
        </TrackSettingsFieldRow>
        <TrackSettingsNumberField
          label="Smoothing window (pixels)"
          value={config.smoothing}
          min={0}
          step={1}
          validate={(value) =>
            Number.isInteger(value) && value >= 0 && value <= 16
              ? undefined
              : "Enter a whole number from 0 to 16."
          }
          onCommit={(smoothing) => updateTrack({ config: { smoothing } })}
        />
        <FormControlLabel
          label="Show reference line"
          control={
            <Switch
              size="small"
              checked={config.referenceLine !== undefined}
              onChange={(_, checked) =>
                updateTrack({ config: { referenceLine: checked ? 0 : undefined } })
              }
            />
          }
        />
        {config.referenceLine !== undefined && (
          <TrackSettingsNumberField
            label="Reference line value"
            value={config.referenceLine}
            validate={() => undefined}
            onCommit={(referenceLine) => updateTrack({ config: { referenceLine } })}
          />
        )}
      </TrackSettingsSection>
      <Button
        size="small"
        sx={{ justifySelf: "start" }}
        onClick={() =>
          updateTrack({
            base: { height: config.defaultHeight, color: config.sources[0].color, display: "full" },
            config: {
              selectedSources: undefined,
              yRange: undefined,
              graphType: "bar",
              windowing: "mean",
              smoothing: 0,
              referenceLine: undefined,
            },
          })
        }
      >
        Restore signal defaults
      </Button>
    </TrackSettingsLayout>
  );
}
