import Button from "@mui/material/Button";
import FormControlLabel from "@mui/material/FormControlLabel";
import Switch from "@mui/material/Switch";
import type { TrackSettingsProps } from "@weng-lab/genomebrowser";
import { checkBigBedLayout } from "../shared/bigBedFileChecks";
import {
  TrackBaseSettings,
  TrackRowHeightSettings,
  TrackSettingsFieldRow,
  TrackSettingsLayout,
  TrackSettingsMultiSelectField,
  TrackSettingsNumberField,
  TrackSettingsRangeFields,
  TrackSettingsSection,
  TrackSettingsUrlField,
  TrackSourceUrlField,
} from "../shared/settings";
import { checkClinVarLayout, type ClinVarItem } from "./fetch";
import {
  clinVarConfigSchema,
  cnvSignificances,
  consequences,
  origins,
  significanceLabels,
  snvSignificances,
  variantLengthLimits,
  variantTypes,
  type ClinVarConfig,
} from "./schema";

type Settings = TrackSettingsProps<ClinVarConfig, ClinVarItem>;

const categoryOptions = significanceLabels.map(
  ({ value, description }) => [String(value), description] as const,
);
const consequenceOptions = consequences.map((value) => [value, value || "Unknown"] as const);
const errorRange = (min: number, max: number) => `Enter a whole number from ${min} to ${max}.`;
const integerInRange = (value: number, min: number, max: number) =>
  Number.isInteger(value) && value >= min && value <= max;

export function ClinVarSettings(props: Settings) {
  const { track, updateTrack } = props;
  const { config } = track;
  const interpretations = config.dataset === "clinvarSubLolly";
  const update = (patch: Partial<ClinVarConfig>) => updateTrack({ config: patch });

  return (
    <TrackSettingsLayout>
      <TrackBaseSettings {...props} showColor={false} />
      {interpretations ? <InterpretationSettings {...props} /> : <VariantSettings {...props} />}
      {props.showSources !== false && (
        <TrackSettingsSection title="Data sources">
          <TrackSourceUrlField
            {...props}
            label="BigBed URL"
            check={(url, options) =>
              checkBigBedLayout(
                url,
                (metadata) => checkClinVarLayout(metadata, config.dataset),
                options,
              )
            }
          />
          {interpretations && (
            <TrackSettingsUrlField
              check={(url, options) =>
                checkBigBedLayout(url, (metadata) => checkClinVarLayout(metadata, "clinvarSub"), {
                  ...options,
                  file: { field: "submissionUrl", name: "submission details file" },
                })
              }
              label="Submission details URL"
              value={config.submissionUrl}
              required
              disabled={track.source === "host"}
              onCommit={(submissionUrl) => update({ submissionUrl })}
            />
          )}
        </TrackSettingsSection>
      )}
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

function VariantSettings(props: Settings) {
  const {
    track: { config },
    updateTrack,
  } = props;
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
        <TrackSettingsMultiSelectField
          label="Clinical significance"
          options={entries(snv ? snvSignificances : cnvSignificances)}
          value={config.filters.significance}
          onChange={(significance) => updateFilters({ significance })}
        />
        <TrackSettingsMultiSelectField
          label="Allele origin"
          options={entries(origins).filter(([value]) => !snv || value !== "NOVO")}
          value={config.filters.origin}
          onChange={(origin) => updateFilters({ origin })}
        />
        <TrackSettingsMultiSelectField
          label="Variant type"
          options={entries(variantTypes)}
          value={config.filters.variantType}
          onChange={(variantType) => updateFilters({ variantType })}
        />
        {snv && (
          <TrackSettingsMultiSelectField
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
        <TrackRowHeightSettings {...props} />
      </TrackSettingsSection>
    </>
  );
}

function InterpretationSettings({ track: { config }, updateTrack }: Settings) {
  const update = (patch: Partial<ClinVarConfig>) => updateTrack({ config: patch });
  return (
    <TrackSettingsSection title="Interpretation display">
      <TrackSettingsMultiSelectField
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
