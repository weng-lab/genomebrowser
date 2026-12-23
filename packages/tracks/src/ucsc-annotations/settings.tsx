import Button from "@mui/material/Button";
import FormControlLabel from "@mui/material/FormControlLabel";
import Switch from "@mui/material/Switch";
import type { TrackSettingsProps } from "@weng-lab/genomebrowser";
import { useState } from "react";
import { checkBigBedLayout } from "../shared/bigBedFileChecks";
import { maxDetailedRowsSchema } from "../shared/layout";
import {
  MaxRowsField,
  TrackBaseSettings,
  TrackRowHeightSettings,
  TrackSettingsFieldRow,
  TrackSettingsLayout,
  TrackSettingsNumberField,
  TrackSettingsSection,
  TrackSourceUrlField,
} from "../shared/settings";
import { checkUcscAnnotationLayout } from "./fetch";
import {
  bedScoreSchema,
  conservedElementsDisplayDefaults,
  type UcscAnnotation,
  type UcscAnnotationConfig,
} from "./schema";

export function UcscAnnotationSettings(
  settings: TrackSettingsProps<UcscAnnotationConfig, UcscAnnotation>,
) {
  const { track, updateTrack } = settings;
  // A successful reset discards accepted and invalid display drafts, even at the same value.
  const [resetCount, setResetCount] = useState(0);
  return (
    <TrackSettingsLayout>
      <TrackBaseSettings
        key={resetCount}
        {...settings}
        showColor={track.config.dataset !== "genomicSuperDups"}
      >
        <TrackRowHeightSettings {...settings} />
      </TrackBaseSettings>
      <TrackSettingsSection title="Display">
        <TrackSettingsFieldRow>
          <MaxRowsField
            key={resetCount}
            schema={maxDetailedRowsSchema}
            value={track.config.maxRows}
            onCommit={(maxRows) => updateTrack({ config: { maxRows } })}
          />
        </TrackSettingsFieldRow>
      </TrackSettingsSection>
      {track.config.dataset === "phastConsElements100way" && (
        <TrackSettingsSection title="Conserved elements">
          <ConservedElementSettings key={resetCount} {...settings} />
          <Button
            onClick={() => {
              if (updateTrack(conservedElementsDisplayDefaults).ok) {
                setResetCount((count) => count + 1);
              }
            }}
          >
            Restore display defaults
          </Button>
        </TrackSettingsSection>
      )}
      {settings.showSources !== false && (
        <TrackSettingsSection title="BigBed">
          <TrackSourceUrlField
            {...settings}
            check={(url, options) =>
              checkBigBedLayout(
                url,
                (metadata) => checkUcscAnnotationLayout(metadata, track.config.dataset),
                options,
              )
            }
          />
        </TrackSettingsSection>
      )}
    </TrackSettingsLayout>
  );
}

function ConservedElementSettings({
  track: { config },
  updateTrack,
}: TrackSettingsProps<UcscAnnotationConfig, UcscAnnotation>) {
  return (
    <>
      <FormControlLabel
        label="Show feature labels in Pack and Full"
        control={
          <Switch
            size="small"
            checked={config.showLabels ?? true}
            onChange={(_, showLabels) => updateTrack({ config: { showLabels } })}
          />
        }
      />
      <FormControlLabel
        label="Shade by BED score (grayscale)"
        control={
          <Switch
            size="small"
            checked={config.shadeByScore ?? false}
            onChange={(_, shadeByScore) => updateTrack({ config: { shadeByScore } })}
          />
        }
      />
      <TrackSettingsFieldRow>
        <TrackSettingsNumberField
          label="Minimum BED score"
          min={0}
          inputMode="numeric"
          value={config.minimumScore ?? 0}
          validate={(score) =>
            bedScoreSchema.safeParse(score).success ? undefined : "Enter an integer from 0 to 1000."
          }
          onCommit={(minimumScore) => updateTrack({ config: { minimumScore } })}
        />
      </TrackSettingsFieldRow>
    </>
  );
}
