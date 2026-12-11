import Button from "@mui/material/Button";
import Checkbox from "@mui/material/Checkbox";
import FormControl from "@mui/material/FormControl";
import FormControlLabel from "@mui/material/FormControlLabel";
import InputLabel from "@mui/material/InputLabel";
import ListItemText from "@mui/material/ListItemText";
import MenuItem from "@mui/material/MenuItem";
import Select from "@mui/material/Select";
import Switch from "@mui/material/Switch";
import { useId } from "react";
import type { TrackSettingsProps } from "@weng-lab/genomebrowser";
import { TrackBaseSettings } from "../shared/settings/trackBaseSettings";
import { TrackSettingsFieldRow } from "../shared/settings/trackSettingsFieldGrid";
import { TrackSettingsLayout } from "../shared/settings/trackSettingsLayout";
import { TrackSettingsNumberField } from "../shared/settings/trackSettingsNumberField";
import { TrackSettingsRangeFields } from "../shared/settings/trackSettingsRangeFields";
import { TrackSettingsSection } from "../shared/settings/trackSettingsSection";
import { TrackSettingsUrlField } from "../shared/settings/trackSettingsUrlField";
import type { ClinVarItem } from "./fetch";
import {
  clinVarConfigSchema,
  cnvSignificances,
  consequences,
  origins,
  significanceLabels,
  snvSignificances,
  variantLengthLimits,
  variantTypes,
} from "./schema";
import type { ClinVarConfig } from "./schema";

type Settings = TrackSettingsProps<ClinVarConfig, ClinVarItem>;

const categoryOptions = significanceLabels.map(
  ({ value, description }) => [String(value), description] as const,
);
const consequenceOptions = consequences.map((value) => [value, value || "Unknown"] as const);
const errorRange = (min: number, max: number) => `Enter a whole number from ${min} to ${max}.`;
const integerInRange = (value: number, min: number, max: number) =>
  Number.isInteger(value) && value >= min && value <= max;

export function ClinVarSettings(props: Settings) {
  const { track, updateTrack, displayOptions } = props;
  const { config } = track;
  const interpretations = config.dataset === "clinvarSubLolly";
  const update = (patch: Partial<ClinVarConfig>) => updateTrack({ config: patch });

  return (
    <TrackSettingsLayout>
      <TrackBaseSettings
        track={track}
        updateTrack={updateTrack}
        displayOptions={displayOptions}
        showColor={false}
      />
      {interpretations ? <InterpretationSettings {...props} /> : <VariantSettings {...props} />}
      <TrackSettingsSection title="Data sources">
        <TrackSettingsUrlField
          label="BigBed URL"
          value={config.url}
          required
          disabled={track.source === "host"}
          onCommit={(url) => update({ url })}
        />
        {interpretations && (
          <TrackSettingsUrlField
            label="Submission details URL"
            value={config.submissionUrl}
            required
            disabled={track.source === "host"}
            onCommit={(submissionUrl) => update({ submissionUrl })}
          />
        )}
      </TrackSettingsSection>
      <Button
        size="small"
        onClick={() =>
          update(
            clinVarConfigSchema.parse({
              dataset: config.dataset,
              url: config.url,
              submissionUrl: config.submissionUrl,
            }),
          )
        }
      >
        Reset annotation settings
      </Button>
    </TrackSettingsLayout>
  );
}

function VariantSettings({ track: { config }, updateTrack }: Settings) {
  const snv = config.dataset === "clinvarMain";
  const limits = variantLengthLimits(config.dataset);
  const update = (patch: Partial<ClinVarConfig>) => updateTrack({ config: patch });
  const updateFilters = (filters: Partial<ClinVarConfig["filters"]>) =>
    update({ filters: { ...config.filters, ...filters } });
  const currentRange = {
    min: config.filters.minLength ?? undefined,
    max: config.filters.maxLength ?? undefined,
  };

  return (
    <>
      <TrackSettingsSection title="Filters">
        <MultiSetting
          label="Clinical significance"
          options={entries(snv ? snvSignificances : cnvSignificances)}
          value={config.filters.significance}
          onChange={(significance) => updateFilters({ significance })}
        />
        <MultiSetting
          label="Allele origin"
          options={entries(origins).filter(([value]) => !snv || value !== "NOVO")}
          value={config.filters.origin}
          onChange={(origin) => updateFilters({ origin })}
        />
        <MultiSetting
          label="Variant type"
          options={entries(variantTypes)}
          value={config.filters.variantType}
          onChange={(variantType) => updateFilters({ variantType })}
        />
        {snv && (
          <MultiSetting
            label="Molecular consequence"
            options={consequenceOptions}
            value={config.filters.consequence}
            onChange={(consequence) => updateFilters({ consequence })}
          />
        )}
        <TrackSettingsRangeFields
          mode="independent"
          range={currentRange}
          minimumLabel="Minimum variant length (bp)"
          maximumLabel="Maximum variant length (bp)"
          onCommit={(range) => {
            const min = range?.min ?? limits.min;
            const max = range?.max ?? limits.max;
            if (
              !integerInRange(min, limits.min, limits.max) ||
              !integerInRange(max, min, limits.max)
            ) {
              return {
                ok: false,
                code: "INVALID_TRACK",
                error: errorRange(limits.min, limits.max),
              };
            }
            return updateFilters({ minLength: range?.min ?? null, maxLength: range?.max ?? null });
          }}
        />
      </TrackSettingsSection>
      <TrackSettingsSection title="Annotations">
        <FormControlLabel
          label="Show labels in Pack and Full"
          control={
            <Switch
              checked={config.showLabels}
              onChange={(_, showLabels) => update({ showLabels })}
            />
          }
        />
        {!snv && (
          <FormControlLabel
            label="Merge spanning variants"
            control={
              <Switch
                checked={config.mergeSpannedItems}
                onChange={(_, mergeSpannedItems) => update({ mergeSpannedItems })}
              />
            }
          />
        )}
        <TrackSettingsFieldRow>
          <TrackSettingsNumberField
            label="Row height"
            min={1}
            value={config.rowHeight}
            validate={(value) => (value >= 1 ? undefined : "Enter at least 1 pixel.")}
            onCommit={(rowHeight) => update({ rowHeight })}
          />
        </TrackSettingsFieldRow>
      </TrackSettingsSection>
    </>
  );
}

function InterpretationSettings({ track: { config }, updateTrack }: Settings) {
  const update = (patch: Partial<ClinVarConfig>) => updateTrack({ config: patch });
  return (
    <TrackSettingsSection title="Interpretation display">
      <MultiSetting
        label="Clinical classification"
        options={categoryOptions}
        value={config.categories.map(String)}
        onChange={(categories) => update({ categories: categories.map(Number) })}
      />
      <TrackSettingsFieldRow>
        <TrackSettingsNumberField
          label="Track height"
          min={11}
          value={config.interpretationHeight}
          validate={(value) => (integerInRange(value, 11, 512) ? undefined : errorRange(11, 512))}
          onCommit={(interpretationHeight) => update({ interpretationHeight })}
        />
        <TrackSettingsNumberField
          label="Minimum submissions"
          min={1}
          value={config.minSubmissions}
          validate={(value) =>
            Number.isSafeInteger(value) && value >= 1 ? undefined : "Enter a positive whole number."
          }
          onCommit={(minSubmissions) => update({ minSubmissions })}
        />
      </TrackSettingsFieldRow>
      <TrackSettingsFieldRow>
        <TrackSettingsNumberField
          label="Circle scale"
          min={0.25}
          value={config.circleScale}
          validate={(value) =>
            value >= 0.25 && value <= 2 ? undefined : "Enter a number from 0.25 to 2."
          }
          onCommit={(circleScale) => update({ circleScale })}
        />
      </TrackSettingsFieldRow>
      <FormControlLabel
        label="Show category labels"
        control={
          <Switch
            checked={config.showCategoryLabels}
            onChange={(_, showCategoryLabels) => update({ showCategoryLabels })}
          />
        }
      />
    </TrackSettingsSection>
  );
}

function entries<T extends string>(options: Partial<Record<T, string>>) {
  return Object.entries(options) as [T, string][];
}

function MultiSetting<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly (readonly [T, string])[];
  value: T[];
  onChange: (values: T[]) => void;
}) {
  const id = useId();
  const labels = new Map(options);
  const selectedKeys = new Set(value);
  return (
    <FormControl size="small" fullWidth>
      <InputLabel id={id}>{label}</InputLabel>
      <Select<T[]>
        labelId={id}
        label={label}
        multiple
        value={value}
        onChange={({ target }) => {
          if (typeof target.value !== "string") {
            onChange(target.value);
          }
        }}
        renderValue={(selected) => selected.map((key) => labels.get(key) ?? key).join(", ")}
      >
        {options.map(([key, text]) => (
          <MenuItem key={key} value={key}>
            <Checkbox checked={selectedKeys.has(key)} />
            <ListItemText primary={text} />
          </MenuItem>
        ))}
      </Select>
    </FormControl>
  );
}
