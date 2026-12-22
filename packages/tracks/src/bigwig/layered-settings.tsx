import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Checkbox from "@mui/material/Checkbox";
import FormControlLabel from "@mui/material/FormControlLabel";
import Switch from "@mui/material/Switch";
import Typography from "@mui/material/Typography";
import type { TrackSettingsProps } from "@weng-lab/genomebrowser";
import {
  ClampIndicatorSettings,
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
  signalSources,
  seriesLabel,
  windows,
  windowLabels,
  type BigWigConfig,
  type BigWigSignalOptions,
} from "./schema";
import type { BigWigPoint } from "./types";
import { FillWithZeroSetting } from "./signalSettings";

type Props = TrackSettingsProps<BigWigConfig, BigWigPoint> & { options: BigWigSignalOptions };

function SourcesSettings({ track: { config }, options, updateTrack }: Props) {
  const sources = signalSources(config.url, options);
  const selected = new Set(selectedSignalSources(config.url, options).map(({ id }) => id));
  const setSelection = (values: ReadonlySet<string>) =>
    updateTrack({
      config: {
        signal: {
          ...options,
          selectedSources: sources.filter(({ id }) => values.has(id)).map(({ id }) => id),
        },
      },
    });

  return (
    <TrackSettingsSection title="Signals">
      <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 1 }}>
        <Typography variant="body2" color="text.secondary">
          {selected.size} selected
        </Typography>
        <Button size="small" onClick={() => setSelection(new Set(sources.map(({ id }) => id)))}>
          Select all
        </Button>
        <Button size="small" onClick={() => setSelection(new Set())}>
          Clear selection
        </Button>
      </Box>
      <Box sx={{ display: "grid", maxHeight: 280, overflowY: "auto", pl: 1 }}>
        {sources.map((source) => (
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

export function LayeredSignalSettings(settings: Props) {
  const {
    track: { config },
    options,
    updateTrack,
  } = settings;
  return (
    <TrackSettingsLayout>
      <TrackBaseSettings {...settings} showColor={options.overlays.length === 0}>
        <TrackHeightSettings {...settings} />
      </TrackBaseSettings>
      {options.overlays.length > 0 && <SourcesSettings {...settings} />}
      <TrackSettingsSection title="Y-axis range">
        <TrackSettingsRangeFields
          mode="independent"
          range={config.yRange ?? config.defaultRange}
          onCommit={(yRange) => updateTrack({ config: { yRange: yRange ?? {} } })}
        />
      </TrackSettingsSection>
      <TrackSettingsSection title="Rendering">
        <FillWithZeroSetting
          checked={config.fillWithZero}
          onChange={(fillWithZero) => updateTrack({ config: { fillWithZero } })}
        />
        <ClampIndicatorSettings
          config={config}
          onChange={(patch) => updateTrack({ config: patch })}
        />
        <TrackSettingsFieldRow>
          <TrackSettingsSelectField
            label="Graph type"
            value={config.graphType ?? "bar"}
            options={graphTypes}
            labels={{ bar: "Bar", points: "Points" }}
            onChange={(graphType) => updateTrack({ config: { graphType } })}
          />
          <TrackSettingsSelectField
            label="Windowing function"
            value={config.windowing ?? "mean"}
            options={windows}
            labels={windowLabels}
            onChange={(windowing) => updateTrack({ config: { windowing } })}
          />
        </TrackSettingsFieldRow>
        <TrackSettingsNumberField
          label="Smoothing window (pixels)"
          value={config.smoothing ?? 0}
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
            base: { height: options.defaultHeight, color: options.primary.color, display: "full" },
            config: {
              signal: { ...options, selectedSources: undefined },
              yRange: undefined,
              graphType: undefined,
              windowing: undefined,
              smoothing: undefined,
              referenceLine: undefined,
              fillWithZero: false,
              showClampIndicators: true,
              clampIndicatorColor: "#ff0000",
            },
          })
        }
      >
        Restore signal defaults
      </Button>
    </TrackSettingsLayout>
  );
}
