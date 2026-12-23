import Button from "@mui/material/Button";
import Checkbox from "@mui/material/Checkbox";
import FormControlLabel from "@mui/material/FormControlLabel";
import Stack from "@mui/material/Stack";
import type { TrackSettingsProps } from "@weng-lab/genomebrowser";
import { checkBigBedLayout } from "../shared/bigBedFileChecks";
import {
  MaxRowsField,
  TrackBaseSettings,
  TrackRowHeightSettings,
  TrackSettingsColorField,
  TrackSettingsLayout,
  TrackSettingsMultiSelectField,
  TrackSettingsSection,
  TrackSettingsSelectField,
  TrackSourceUrlField,
} from "../shared/settings";
import { hgncLabelNames } from "./presentation";
import {
  hgncDefaultColor,
  hgncLabelFields,
  hgncLocusTypeFilter,
  hgncLocusTypes,
  type HgncConfig,
  type HgncFeature,
} from "./schema";
import { checkHgncLayout } from "./source";

const colorModes = ["source", "track"] as const;
const labelOptions = hgncLabelFields.map((field) => [field, hgncLabelNames[field]] as const);
const locusTypeOptions = hgncLocusTypes.map((type) => [type, type] as const);
const allLocusTypes = [...hgncLocusTypes];

export function HgncSettings(settings: TrackSettingsProps<HgncConfig, HgncFeature>) {
  const { track, updateTrack } = settings;
  const { config } = track;
  const locusTypes = hgncLocusTypeFilter(config.locusTypes);
  return (
    <TrackSettingsLayout>
      <TrackBaseSettings {...settings} showColor={false}>
        <TrackRowHeightSettings {...settings} />
      </TrackBaseSettings>
      <TrackSettingsSection title="HGNC annotations">
        <TrackSettingsMultiSelectField
          label="Feature labels"
          options={labelOptions}
          value={config.labels}
          emptyText="No labels"
          onChange={(labels) => updateTrack({ config: { labels } })}
        />
        <TrackSettingsMultiSelectField
          label="Locus types"
          options={locusTypeOptions}
          value={locusTypes ?? allLocusTypes}
          searchLabel="Filter locus type options"
          allText="All locus types"
          emptyText="No locus types"
          onChange={(selected) =>
            updateTrack({ config: { locusTypes: hgncLocusTypeFilter(selected) } })
          }
        />
        <Stack direction="row" spacing={1}>
          <Button
            size="small"
            disabled={locusTypes === undefined}
            onClick={() => updateTrack({ config: { locusTypes: undefined } })}
          >
            Select all locus types
          </Button>
          <Button
            size="small"
            disabled={locusTypes?.length === 0}
            onClick={() => updateTrack({ config: { locusTypes: [] } })}
          >
            Clear all locus types
          </Button>
        </Stack>
        <TrackSettingsSelectField
          label="Color by"
          value={config.colorMode}
          options={colorModes}
          labels={{ source: "UCSC feature colors", track: "Track color" }}
          onChange={(colorMode) => updateTrack({ config: { colorMode } })}
        />
        <TrackSettingsColorField
          label="Color"
          value={track.base.color}
          onCommit={(color) => updateTrack({ base: { color }, config: { colorMode: "track" } })}
        />
        <Button
          size="small"
          disabled={config.colorMode === "source" && track.base.color === hgncDefaultColor}
          onClick={() =>
            updateTrack({
              base: { color: hgncDefaultColor },
              config: { colorMode: "source" },
            })
          }
        >
          Reset UCSC colors
        </Button>
        <MaxRowsField
          value={config.maxRows}
          onCommit={(maxRows) => updateTrack({ config: { maxRows } })}
        />
        <FormControlLabel
          label="Display as density graph"
          control={
            <Checkbox
              checked={config.densityGraph}
              onChange={(_, densityGraph) => updateTrack({ config: { densityGraph } })}
            />
          }
        />
      </TrackSettingsSection>
      {settings.showSources !== false && (
        <TrackSettingsSection title="BigBed">
          <TrackSourceUrlField
            {...settings}
            check={(url, options) => checkBigBedLayout(url, checkHgncLayout, options)}
          />
        </TrackSettingsSection>
      )}
    </TrackSettingsLayout>
  );
}
