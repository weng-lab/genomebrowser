import Autocomplete from "@mui/material/Autocomplete";
import Button from "@mui/material/Button";
import Checkbox from "@mui/material/Checkbox";
import FormControlLabel from "@mui/material/FormControlLabel";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import type { TrackSettingsProps } from "@weng-lab/genomebrowser";
import {
  MaxRowsField,
  TrackBaseSettings,
  TrackRowHeightSettings,
  TrackSettingsColorField,
  TrackSettingsLayout,
  TrackSettingsSection,
  TrackSettingsSelectField,
  TrackSourceUrlField,
} from "../shared/settings";
import { hgncLabelNames } from "./presentation";
import {
  hgncDefaultColor,
  hgncLabelFields,
  hgncLocusTypes,
  type HgncConfig,
  type HgncFeature,
} from "./schema";

const colorModes = ["source", "track"] as const;

export function HgncSettings(settings: TrackSettingsProps<HgncConfig, HgncFeature>) {
  const { track, updateTrack } = settings;
  const { config } = track;
  return (
    <TrackSettingsLayout>
      <TrackBaseSettings {...settings} showColor={false}>
        <TrackRowHeightSettings {...settings} />
      </TrackBaseSettings>
      <TrackSettingsSection title="HGNC annotations">
        <Autocomplete
          multiple
          size="small"
          limitTags={2}
          disableCloseOnSelect
          options={hgncLabelFields}
          value={config.labels}
          getOptionLabel={(field) => hgncLabelNames[field]}
          onChange={(_, labels) => updateTrack({ config: { labels } })}
          renderInput={(params) => <TextField {...params} label="Feature labels" />}
        />
        <Autocomplete
          multiple
          size="small"
          limitTags={2}
          disableCloseOnSelect
          options={hgncLocusTypes}
          value={config.locusTypes ?? [...hgncLocusTypes]}
          onChange={(_, selected) => {
            const locusTypes = selected.length === hgncLocusTypes.length ? undefined : selected;
            updateTrack({ config: { locusTypes } });
          }}
          renderInput={(params) => <TextField {...params} label="Locus types" />}
        />
        <Stack direction="row" spacing={1}>
          <Button
            size="small"
            disabled={config.locusTypes === undefined}
            onClick={() => updateTrack({ config: { locusTypes: undefined } })}
          >
            Select all locus types
          </Button>
          <Button
            size="small"
            disabled={config.locusTypes?.length === 0}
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
      <TrackSettingsSection title="BigBed">
        <TrackSourceUrlField {...settings} />
      </TrackSettingsSection>
    </TrackSettingsLayout>
  );
}
