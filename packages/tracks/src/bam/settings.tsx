import Checkbox from "@mui/material/Checkbox";
import FormControlLabel from "@mui/material/FormControlLabel";
import Switch from "@mui/material/Switch";
import type { TrackMutationResult, TrackSettingsProps } from "@weng-lab/genomebrowser";
import {
  BasePairDetailSettings,
  ClampIndicatorSettings,
  MaxRowsField,
  TrackBaseSettings,
  TrackSettingsColorField,
  TrackSettingsFieldGrid,
  TrackSettingsFieldRow,
  TrackSettingsFullRow,
  TrackSettingsLayout,
  TrackSettingsNumberField,
  TrackSettingsSection,
  TrackSettingsSelectField,
  TrackSettingsTextField,
  TrackSettingsUrlField,
  parseFiniteNumber,
} from "../shared/settings";
import type { BamRecord } from "@weng-lab/genomic-reader";
import { checkBamFiles, checkBamReplacement, checkBamSequence } from "./check";
import type { BamConfig } from "./schema";

const validateSectionHeight = (value: number) =>
  Number.isInteger(value) && value >= 10 && value <= 1000
    ? undefined
    : "Enter an integer from 10 to 1000.";

export function BamSettings(settings: TrackSettingsProps<BamConfig, BamRecord>) {
  const { track, updateTrack, showSources = true } = settings;
  const config = track.config;
  // Track patches are shallow, so nested groups are sent whole.
  const updateStrandColors = (strandColors: Partial<BamConfig["strandColors"]>) =>
    updateTrack({ config: { strandColors: { ...config.strandColors, ...strandColors } } });
  const updateAlignments = (alignments: Partial<BamConfig["alignments"]>) =>
    updateTrack({
      config: { alignments: { ...config.alignments, ...alignments } },
    });
  const updateFilters = (filters: Partial<BamConfig["filters"]>) =>
    updateTrack({ config: { filters: { ...config.filters, ...filters } } });
  const updateCoverage = (coverage: Partial<BamConfig["coverage"]>) =>
    updateTrack({ config: { coverage: { ...config.coverage, ...coverage } } });
  const updateJunctions = (junctions: Partial<BamConfig["junctions"]>) =>
    updateTrack({ config: { junctions: { ...config.junctions, ...junctions } } });
  const shownSections = [
    config.coverage.show,
    config.junctions.show,
    config.alignments.show,
  ].filter(Boolean).length;
  const sectionSwitch = (
    label: string,
    checked: boolean,
    onChange: (show: boolean) => TrackMutationResult,
  ) => (
    <FormControlLabel
      label={label}
      sx={{ m: 0, minWidth: 0 }}
      control={
        <Switch
          size="small"
          checked={checked}
          // At least one section must stay visible.
          disabled={checked && shownSections === 1}
          onChange={(_, show) => onChange(show)}
        />
      }
    />
  );
  return (
    <TrackSettingsLayout>
      <TrackBaseSettings {...settings} showColor={false} />
      <TrackSettingsSection title="Sections">
        <TrackSettingsFieldRow>
          {sectionSwitch("Coverage", config.coverage.show, (show) => updateCoverage({ show }))}
          {sectionSwitch("Splice junctions", config.junctions.show, (show) =>
            updateJunctions({ show }),
          )}
          {sectionSwitch("Alignments", config.alignments.show, (show) =>
            updateAlignments({ show }),
          )}
        </TrackSettingsFieldRow>
      </TrackSettingsSection>
      <TrackSettingsSection title="Strand colors">
        <TrackSettingsFieldRow>
          <TrackSettingsColorField
            label="Forward color"
            value={config.strandColors.forward}
            onCommit={(forward) => updateStrandColors({ forward })}
          />
          <TrackSettingsColorField
            label="Reverse color"
            value={config.strandColors.reverse}
            onCommit={(reverse) => updateStrandColors({ reverse })}
          />
        </TrackSettingsFieldRow>
      </TrackSettingsSection>
      {config.coverage.show && (
        <CoverageSettings coverage={config.coverage} updateCoverage={updateCoverage} />
      )}
      {config.junctions.show && (
        <TrackSettingsSection title="Splice junctions">
          <TrackSettingsFieldRow>
            <TrackSettingsNumberField
              label="Junction height"
              min={10}
              value={config.junctions.height}
              validate={validateSectionHeight}
              onCommit={(height) => updateJunctions({ height })}
            />
          </TrackSettingsFieldRow>
          <TrackSettingsFieldRow>
            <TrackSettingsNumberField
              label="Minimum supporting alignments"
              min={1}
              value={config.junctions.minimumSupport}
              validate={(value) =>
                Number.isInteger(value) && value >= 1
                  ? undefined
                  : "Enter an integer of at least 1."
              }
              onCommit={(minimumSupport) => updateJunctions({ minimumSupport })}
            />
            <TrackSettingsTextField
              label="Maximum intron span (bp)"
              placeholder="No limit"
              value={config.junctions.maximumSpan?.toString() ?? ""}
              validate={(value) =>
                value.trim() === "" ||
                (/^[1-9]\d*$/.test(value.trim()) && Number.isSafeInteger(Number(value.trim())))
                  ? undefined
                  : `Enter an integer from 1 to ${Number.MAX_SAFE_INTEGER}, or leave blank for no limit.`
              }
              onCommit={(value) =>
                updateJunctions({
                  maximumSpan: value.trim() === "" ? undefined : Number(value.trim()),
                })
              }
            />
          </TrackSettingsFieldRow>
          <FormControlLabel
            label="Show support counts"
            control={
              <Switch
                size="small"
                checked={config.junctions.showCounts}
                onChange={(_, showCounts) => updateJunctions({ showCounts })}
              />
            }
          />
        </TrackSettingsSection>
      )}
      {config.alignments.show && (
        <TrackSettingsSection title="Alignments">
          <TrackSettingsFieldRow>
            <TrackSettingsNumberField
              label="Row height"
              min={1}
              value={config.alignments.rowHeight}
              validate={(value) => (value >= 1 ? undefined : "Enter at least 1 pixel.")}
              onCommit={(rowHeight) => updateAlignments({ rowHeight })}
            />
          </TrackSettingsFieldRow>
          <TrackSettingsFieldRow>
            <MaxRowsField
              value={config.alignments.maxRows}
              onCommit={(maxRows) => updateAlignments({ maxRows })}
            />
          </TrackSettingsFieldRow>
        </TrackSettingsSection>
      )}
      <TrackSettingsSection title="Filters">
        <TrackSettingsFieldRow>
          <TrackSettingsNumberField
            label="Minimum mapping quality"
            min={0}
            value={config.filters.minimumMappingQuality}
            validate={(value) =>
              Number.isInteger(value) && value >= 0 && value <= 254
                ? undefined
                : "Enter an integer from 0 to 254."
            }
            onCommit={(minimumMappingQuality) => updateFilters({ minimumMappingQuality })}
          />
        </TrackSettingsFieldRow>
        <FormControlLabel
          label="Show duplicate reads"
          control={
            <Checkbox
              checked={config.filters.includeDuplicates}
              onChange={(_, includeDuplicates) => updateFilters({ includeDuplicates })}
            />
          }
        />
      </TrackSettingsSection>
      <BasePairDetailSettings
        unavailableReason={
          !config.alignments.show
            ? "Enable Alignments above to show letters on this track."
            : track.base.display !== "pack" && track.base.display !== "full"
              ? "Choose Pack or Full display above to show letters on this track."
              : config.alignments.rowHeight < 10
                ? "Increase row height to at least 10 pixels to show letters on this track."
                : undefined
        }
      />
      <TrackSettingsSection title={showSources ? "BAM source" : "Zoom limit"}>
        {showSources && (
          <TrackSettingsFieldGrid>
            <TrackSettingsFullRow>
              <TrackSettingsUrlField
                check={checkBamReplacement}
                label="BAM URL"
                required
                disabled={track.source === "host"}
                value={config.url}
                onCommit={(url, files) => updateTrack({ config: { url, ...files } })}
              />
            </TrackSettingsFullRow>
            <TrackSettingsFullRow>
              <TrackSettingsUrlField
                check={(indexUrl, options) => checkBamFiles({ url: config.url, indexUrl }, options)}
                label="BAI URL"
                required
                disabled={track.source === "host"}
                value={config.indexUrl}
                onCommit={(indexUrl) => updateTrack({ config: { indexUrl } })}
              />
            </TrackSettingsFullRow>
            <TrackSettingsFullRow>
              <TrackSettingsUrlField
                check={checkBamSequence}
                label="Reference 2bit URL"
                disabled={track.source === "host"}
                value={config.sequenceUrl ?? ""}
                onCommit={(sequenceUrl) =>
                  updateTrack({
                    config: { sequenceUrl: sequenceUrl.trim() || undefined },
                  })
                }
              />
            </TrackSettingsFullRow>
          </TrackSettingsFieldGrid>
        )}
        <TrackSettingsFieldRow>
          <TrackSettingsNumberField
            label="Maximum window (bp)"
            min={1}
            value={config.maxWindow}
            validate={(value) =>
              Number.isInteger(value) && value >= 1 && value <= 100_000
                ? undefined
                : "Enter an integer from 1 to 100000."
            }
            onCommit={(maxWindow) => updateTrack({ config: { maxWindow } })}
          />
        </TrackSettingsFieldRow>
      </TrackSettingsSection>
    </TrackSettingsLayout>
  );
}

function CoverageSettings({
  coverage,
  updateCoverage,
}: {
  coverage: BamConfig["coverage"];
  updateCoverage: (patch: Partial<BamConfig["coverage"]>) => TrackMutationResult;
}) {
  return (
    <TrackSettingsSection title="Coverage">
      <TrackSettingsFieldRow>
        <TrackSettingsNumberField
          label="Coverage height"
          min={10}
          value={coverage.height}
          validate={validateSectionHeight}
          onCommit={(height) => updateCoverage({ height })}
        />
      </TrackSettingsFieldRow>
      <TrackSettingsFieldRow>
        <TrackSettingsSelectField
          label="Graph"
          value={coverage.graph}
          options={["bars", "line"]}
          onChange={(graph) => updateCoverage({ graph })}
        />
        <TrackSettingsSelectField
          label="Summarize each pixel by"
          value={coverage.aggregation}
          options={["mean", "max"]}
          onChange={(aggregation) => updateCoverage({ aggregation })}
        />
      </TrackSettingsFieldRow>
      <TrackSettingsFieldRow>
        {(["forwardMax", "reverseMax"] as const).map((bound) => (
          <TrackSettingsTextField
            key={bound}
            label={bound === "forwardMax" ? "Forward maximum" : "Reverse maximum"}
            placeholder="Auto"
            value={coverage.scale.mode === "fixed" ? String(coverage.scale[bound] ?? "") : ""}
            validate={(value) => {
              if (value.trim() === "") return undefined;
              const parsed = parseFiniteNumber(value);
              return parsed.ok && parsed.value > 0
                ? undefined
                : "Enter a positive number, or leave blank for automatic scaling.";
            }}
            onCommit={(value) => {
              const limits = {
                ...(coverage.scale.mode === "fixed" ? coverage.scale : {}),
                [bound]: value.trim() === "" ? undefined : Number(value),
              };
              return updateCoverage({
                scale:
                  limits.forwardMax === undefined && limits.reverseMax === undefined
                    ? { mode: "auto" }
                    : { ...limits, mode: "fixed" },
              });
            }}
          />
        ))}
      </TrackSettingsFieldRow>
      <ClampIndicatorSettings config={coverage} onChange={updateCoverage} />
    </TrackSettingsSection>
  );
}
