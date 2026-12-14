import { useId, useState } from "react";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import FormControl from "@mui/material/FormControl";
import InputLabel from "@mui/material/InputLabel";
import MenuItem from "@mui/material/MenuItem";
import Select from "@mui/material/Select";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import type { TrackSettingsProps } from "@weng-lab/genomebrowser";
import { TrackBaseSettings } from "../shared/settings/trackBaseSettings";
import { TrackDimensionField } from "../shared/settings/trackDimensionField";
import { minimumRowHeight } from "../shared/layout/rowLayout";
import { TrackSettingsColorField } from "../shared/settings/trackSettingsColorField";
import { TrackSettingsFieldRow } from "../shared/settings/trackSettingsFieldGrid";
import { TrackSettingsLayout } from "../shared/settings/trackSettingsLayout";
import { TrackSettingsNumberField } from "../shared/settings/trackSettingsNumberField";
import { TrackSettingsSection } from "../shared/settings/trackSettingsSection";
import { TrackSettingsUrlField } from "../shared/settings/trackSettingsUrlField";
import { classLabels, consequenceInfo, propertyLabels } from "./presentation";
import {
  dbSnpConfigSchema,
  dbSnpDatasets,
  densityAggregations,
  detailSpanSchema,
  frequencySources,
  graphHeightSchema,
  graphMaximumSchema,
  labelParts,
  mafSchema,
  maxRowsSchema,
  variantClasses,
  type DbSnpConfig,
  type DbSnpVariant,
} from "./schema";

const labelOptions: Record<DbSnpConfig["labels"][number], string> = {
  rs: "rs identifier",
  refAlt: "Reference / alternate alleles",
  majorMinor: "Major / minor alleles",
  maf: "Minor allele frequency",
  consequence: "Functional consequence",
};

const legend = [
  [1583, "Protein-altering and splice-site variants"],
  [1819, "Synonymous variants"],
  [1623, "UTR and non-coding transcript variants"],
  [0, "Other or unannotated variants"],
] as const;

export function DbSnpSettings(settings: TrackSettingsProps<DbSnpConfig, DbSnpVariant>) {
  const { track, updateTrack, updateTracksOfType, displayOptions } = settings;
  const { config } = track;
  const [error, setError] = useState<string>();
  const change = (config: Partial<DbSnpConfig>) => {
    const result = updateTrack({ config });
    setError(result.ok ? undefined : result.error);
    return result;
  };

  function reset() {
    const { dataset } = config;
    const defaults = dbSnpConfigSchema.parse({
      dataset,
      url: track.source === "host" ? config.url : dbSnpDatasets[dataset].url,
    });
    const result = updateTrack({
      config: { ...defaults, detailSpan: undefined },
      base: { display: dbSnpDatasets[dataset].display, color: "#000000" },
    });
    setError(result.ok ? undefined : result.error);
  }

  return (
    <TrackSettingsLayout>
      <TrackBaseSettings
        track={track}
        updateTrack={updateTrack}
        displayOptions={displayOptions}
        showColor={false}
      >
        <TrackDimensionField
          label="Row height"
          min={minimumRowHeight}
          value={config.rowHeight}
          validate={(rowHeight) =>
            rowHeight >= minimumRowHeight ? undefined : `Enter at least ${minimumRowHeight} pixel.`
          }
          onCommit={(rowHeight) => change({ rowHeight })}
          onApplyToAll={(rowHeight) => updateTracksOfType(() => ({ config: { rowHeight } }))}
        />
      </TrackBaseSettings>
      <TrackSettingsSection title="Labels and frequency">
        <MultipleOptions
          label="Variant labels"
          value={config.labels}
          options={labelOptions}
          onChange={(labels) => {
            change({ labels: labels.map((label) => labelParts.parse(label)) });
          }}
        />
        <TextField
          select
          fullWidth
          size="small"
          label="Frequency source"
          value={config.frequencySource}
          onChange={(event) =>
            change({ frequencySource: frequencySources.parse(event.target.value) })
          }
        >
          {frequencySources.options.map((source) => (
            <MenuItem key={source} value={source}>
              {source}
            </MenuItem>
          ))}
        </TextField>
      </TrackSettingsSection>
      <TrackSettingsSection title="Filters">
        <TrackSettingsNumberField
          label="Minimum MAF"
          value={config.minMaf}
          min={0}
          step="any"
          validate={(value) =>
            mafSchema.safeParse(value).success ? undefined : "Enter a value from 0 to 0.5."
          }
          onCommit={(minMaf) => change({ minMaf })}
        />
        <Typography variant="caption" color="text.secondary">
          Zero clears the frequency filter. A positive minimum excludes variants without data for
          the selected source.
        </Typography>
        <MultipleOptions
          label="Variant classes"
          value={config.classes}
          options={classLabels}
          onChange={(classes) => {
            change({ classes: classes.map((value) => variantClasses.parse(value)) });
          }}
        />
        <MultipleOptions
          label="Functional consequences"
          value={config.consequences.map(String)}
          options={Object.fromEntries(
            Array.from(consequenceInfo, ([id, { label }]) => [id, label]),
          )}
          onChange={(values) => {
            change({ consequences: values.map(Number) });
          }}
        />
        <MultipleOptions
          label="Variant properties"
          value={config.properties}
          options={{ ...propertyLabels, multiallelic: "Multiple alternate alleles" }}
          onChange={(properties) => {
            change({ properties });
          }}
        />
        <Button
          sx={{ justifySelf: "start" }}
          onClick={() => change({ minMaf: 0, classes: [], consequences: [], properties: [] })}
        >
          Clear filters
        </Button>
      </TrackSettingsSection>
      <TrackSettingsSection title="Density and limits">
        <TrackSettingsFieldRow>
          <TrackSettingsNumberField
            label="Detail query span (bp)"
            value={config.detailSpan ?? dbSnpDatasets[config.dataset].detailSpan}
            min={100}
            step={1}
            validate={(value) =>
              detailSpanSchema.safeParse(value).success
                ? undefined
                : "Enter a whole number from 100 to 200,000."
            }
            onCommit={(detailSpan) => change({ detailSpan })}
          />
          <TrackSettingsNumberField
            label="Maximum rows"
            value={config.maxRows}
            min={1}
            step={1}
            validate={(value) =>
              maxRowsSchema.safeParse(value).success
                ? undefined
                : "Enter a whole number from 1 to 250."
            }
            onCommit={(maxRows) => change({ maxRows })}
          />
        </TrackSettingsFieldRow>
        <TrackSettingsFieldRow>
          <TrackSettingsNumberField
            label="Graph height"
            value={config.graphHeight}
            min={12}
            step={1}
            validate={(value) =>
              graphHeightSchema.safeParse(value).success
                ? undefined
                : "Enter a whole number from 12 to 120."
            }
            onCommit={(graphHeight) => change({ graphHeight })}
          />
          <TrackSettingsNumberField
            label="Graph maximum (0 for auto)"
            value={config.graphMaximum}
            min={0}
            step="any"
            validate={(value) =>
              graphMaximumSchema.safeParse(value).success
                ? undefined
                : "Enter a value from 0 to 100,000."
            }
            onCommit={(graphMaximum) => change({ graphMaximum })}
          />
        </TrackSettingsFieldRow>
        <TrackSettingsFieldRow>
          <TextField
            select
            fullWidth
            size="small"
            label="Mapping depth per bin"
            value={config.graphAggregation}
            onChange={(event) =>
              change({ graphAggregation: densityAggregations.parse(event.target.value) })
            }
          >
            <MenuItem value="mean">Mean</MenuItem>
            <MenuItem value="max">Peak</MenuItem>
          </TextField>
          <TrackSettingsColorField
            label="Graph color"
            value={track.base.color}
            onCommit={(color) => updateTrack({ base: { color } })}
          />
        </TrackSettingsFieldRow>
      </TrackSettingsSection>
      <TrackSettingsSection title="Consequence colors">
        {legend.map(([id, label]) => (
          <Box key={id} sx={{ display: "flex", gap: 1, alignItems: "center" }}>
            <Box
              sx={{
                bgcolor: consequenceInfo.get(id)?.color,
                width: 12,
                height: 12,
                border: 1,
                borderColor: "divider",
              }}
            />
            <Typography variant="body2">{label}</Typography>
          </Box>
        ))}
        <Typography variant="caption" color="text.secondary">
          Colors describe functional consequences. Clinical significance is reported separately when
          available.
        </Typography>
      </TrackSettingsSection>
      <TrackSettingsSection title="BigBed">
        <TrackSettingsUrlField
          disabled={track.source === "host"}
          required
          value={config.url}
          onCommit={(url) => change({ url })}
        />
      </TrackSettingsSection>
      <Button sx={{ justifySelf: "start" }} onClick={reset}>
        Reset dbSNP settings
      </Button>
      {error && <Alert severity="error">{error}</Alert>}
    </TrackSettingsLayout>
  );
}

function MultipleOptions({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string[];
  options: Record<string, string>;
  onChange: (value: string[]) => void;
}) {
  const labelId = useId();
  return (
    <FormControl size="small" fullWidth>
      <InputLabel id={labelId}>{label}</InputLabel>
      <Select<string[]>
        multiple
        labelId={labelId}
        label={label}
        value={value}
        onChange={(event) => {
          const selected = event.target.value;
          onChange(typeof selected === "string" ? selected.split(",") : selected);
        }}
      >
        {Object.entries(options).map(([id, label]) => (
          <MenuItem key={id} value={id}>
            {label}
          </MenuItem>
        ))}
      </Select>
    </FormControl>
  );
}
