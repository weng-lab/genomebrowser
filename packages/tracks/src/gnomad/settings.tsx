import { useId } from "react";
import Button from "@mui/material/Button";
import FormControl from "@mui/material/FormControl";
import InputLabel from "@mui/material/InputLabel";
import MenuItem from "@mui/material/MenuItem";
import Select from "@mui/material/Select";
import type { TrackSettingsProps } from "@weng-lab/genomebrowser";
import {
  MaxRowsField,
  TrackBaseSettings,
  TrackRowHeightSettings,
  TrackSettingsFieldRow,
  TrackSettingsLayout,
  TrackSettingsNumberField,
  TrackSettingsRangeFields,
  TrackSettingsSection,
  TrackSettingsSelectField,
} from "../shared/settings";
import {
  defaultAnnotations,
  defaultPliRange,
  defaultQualityFlags,
  defaultZScoreRange,
} from "./presentation";
import {
  annotations,
  cnvTypes,
  colorModes,
  consequences,
  gnomadConfigSchema,
  isVariantDataset,
  qualityFlags,
  transcriptLabels,
  variantLabels,
  type GnomadConfig,
  type GnomadItem,
} from "./schema";

type Props = TrackSettingsProps<GnomadConfig, GnomadItem>;
const consequencesLabel = (value: string) => value.replaceAll("_", " ");

function MultiSelect<Option extends string>({
  label,
  values,
  options,
  optionLabel = (value) => value,
  emptyLabel,
  onChange,
}: {
  label: string;
  values: Option[];
  options: readonly Option[];
  optionLabel?: (value: Option) => string;
  emptyLabel: string;
  onChange: (values: Option[]) => void;
}) {
  const id = useId();
  return (
    <FormControl fullWidth size="small">
      <InputLabel id={id} shrink>
        {label}
      </InputLabel>
      <Select<Option[]>
        labelId={id}
        label={label}
        displayEmpty
        multiple
        notched
        value={values}
        renderValue={(selected) =>
          selected.length ? selected.map(optionLabel).join(", ") : emptyLabel
        }
        onChange={({ target: { value } }) => {
          const selected = new Set(typeof value === "string" ? value.split(",") : value);
          onChange(options.filter((option) => selected.has(option)));
        }}
      >
        {options.map((option) => (
          <MenuItem key={option} value={option}>
            {optionLabel(option)}
          </MenuItem>
        ))}
      </Select>
    </FormControl>
  );
}

function VariantSettings({ track: { config }, updateTrack }: Props) {
  return (
    <TrackSettingsSection title="Variants">
      <MultiSelect
        label="Variant labels"
        values={config.variantLabels}
        options={variantLabels}
        optionLabel={(option) => (option === "rsId" ? "dbSNP rsID" : "gnomAD display name")}
        emptyLabel="No labels"
        onChange={(variantLabels) => updateTrack({ config: { variantLabels } })}
      />
      <TrackSettingsFieldRow>
        <MultiSelect
          label="Functional annotation"
          values={config.annotations ?? defaultAnnotations}
          options={annotations}
          emptyLabel="No annotations"
          onChange={(annotations) => updateTrack({ config: { annotations } })}
        />
        <MultiSelect
          label="Quality status"
          values={config.qualityFlags ?? defaultQualityFlags}
          options={qualityFlags}
          emptyLabel="No statuses"
          onChange={(qualityFlags) => updateTrack({ config: { qualityFlags } })}
        />
      </TrackSettingsFieldRow>
      <MultiSelect
        label="Variant consequence"
        values={config.consequences ?? []}
        options={consequences}
        optionLabel={consequencesLabel}
        emptyLabel="All consequences"
        onChange={(consequences) => updateTrack({ config: { consequences } })}
      />
      <TrackSettingsNumberField
        label="Minimum allele frequency (0–1)"
        value={config.minimumFrequency}
        min={0}
        validate={(value) =>
          value < 0 || value > 1 ? "Enter a fraction between 0 and 1." : undefined
        }
        onCommit={(minimumFrequency) => updateTrack({ config: { minimumFrequency } })}
      />
    </TrackSettingsSection>
  );
}

function ConstraintSettings({ track: { config }, updateTrack }: Props) {
  return (
    <TrackSettingsSection title="Transcript constraint">
      <MultiSelect
        label="Transcript labels"
        values={config.transcriptLabels}
        options={transcriptLabels}
        optionLabel={(option) => (option === "gene" ? "Gene symbol" : "Transcript ID")}
        emptyLabel="No labels"
        onChange={(transcriptLabels) => updateTrack({ config: { transcriptLabels } })}
      />
      {config.dataset === "pliByTranscriptV4_1_1" ? (
        <>
          <TrackSettingsRangeFields
            mode="independent"
            allowEqual
            minimumLabel="Minimum LOEUF"
            maximumLabel="Maximum LOEUF"
            range={config.loeuf}
            onCommit={(loeuf) => updateTrack({ config: { loeuf } })}
          />
          <TrackSettingsRangeFields
            mode="independent"
            allowEqual
            minimumLabel="Minimum pLI (0–1)"
            maximumLabel="Maximum pLI (0–1)"
            range={config.pli}
            onCommit={(pli) => updateTrack({ config: { pli } })}
          />
        </>
      ) : (
        <TrackSettingsRangeFields
          mode="independent"
          allowEqual
          minimumLabel="Minimum missense Z-score"
          maximumLabel="Maximum missense Z-score"
          range={config.zScore}
          onCommit={(zScore) => updateTrack({ config: { zScore } })}
        />
      )}
    </TrackSettingsSection>
  );
}

export function GnomadSettings(settings: Props) {
  const {
    track: { config },
    updateTrack,
  } = settings;
  const variant = isVariantDataset(config.dataset);
  return (
    <TrackSettingsLayout>
      <TrackBaseSettings {...settings}>
        <TrackRowHeightSettings {...settings} />
      </TrackBaseSettings>
      <TrackSettingsSection title="Appearance">
        <TrackSettingsFieldRow>
          <TrackSettingsSelectField
            label="Color by"
            value={config.colorMode}
            options={colorModes}
            labels={{ source: "Source colors", track: "Track color" }}
            onChange={(colorMode) => updateTrack({ config: { colorMode } })}
          />
          <MaxRowsField
            value={config.maxRows}
            onCommit={(maxRows) => updateTrack({ config: { maxRows } })}
          />
        </TrackSettingsFieldRow>
      </TrackSettingsSection>
      {variant ? (
        <VariantSettings {...settings} />
      ) : config.dataset === "gnomadCopyNumberVariants" ? (
        <TrackSettingsSection title="Copy number variants">
          <TrackSettingsSelectField
            label="CNV type"
            value={config.cnvType}
            options={cnvTypes}
            labels={{ all: "All CNVs", DEL: "Deletion", DUP: "Duplication" }}
            onChange={(cnvType) => updateTrack({ config: { cnvType } })}
          />
          <TrackSettingsRangeFields
            mode="independent"
            allowEqual
            minimumLabel="Minimum site frequency (0–1)"
            maximumLabel="Maximum site frequency (0–1)"
            range={config.siteFrequency}
            onCommit={(siteFrequency) => updateTrack({ config: { siteFrequency } })}
          />
          <TrackSettingsRangeFields
            mode="independent"
            allowEqual
            minimumLabel="Minimum sample count"
            maximumLabel="Maximum sample count"
            range={config.sampleCount}
            onCommit={(sampleCount) => updateTrack({ config: { sampleCount } })}
          />
        </TrackSettingsSection>
      ) : (
        <ConstraintSettings {...settings} />
      )}
      <Button
        size="small"
        sx={{ justifySelf: "start", textTransform: "none" }}
        onClick={() =>
          updateTrack({
            base: { display: variant ? "squish" : "pack", color: "#555555" },
            config: {
              ...gnomadConfigSchema.parse({ url: config.url, dataset: config.dataset }),
              annotations: undefined,
              qualityFlags: undefined,
              consequences: undefined,
              pli: config.dataset === "pliByTranscriptV4_1_1" ? defaultPliRange : undefined,
              loeuf: undefined,
              siteFrequency: undefined,
              sampleCount: undefined,
              zScore:
                config.dataset === "missenseByTranscriptV4_1_1" ? defaultZScoreRange : undefined,
            },
          })
        }
      >
        Restore gnomAD defaults
      </Button>
    </TrackSettingsLayout>
  );
}
