import type { TrackSettingsProps } from "@weng-lab/genomebrowser";
import { checkBigBedLayout } from "../shared/bigBedFileChecks";
import {
  MaxRowsField,
  TrackBaseSettings,
  TrackRowHeightSettings,
  TrackSettingsFieldRow,
  TrackSettingsLayout,
  TrackSettingsSection,
  TrackSettingsSelectField,
  TrackSourceUrlField,
} from "../shared/settings";
import { variantFilters, type DgvConfig, type DgvVariant } from "./schema";
import { checkDgvLayout } from "./source";

const colorModes = ["variant", "track"] as const;

export function DgvSettings(settings: TrackSettingsProps<DgvConfig, DgvVariant>) {
  const { track, updateTrack } = settings;
  const { config } = track;
  return (
    <TrackSettingsLayout>
      <TrackBaseSettings {...settings}>
        <TrackRowHeightSettings {...settings} />
      </TrackBaseSettings>
      <TrackSettingsSection title="Variants">
        <TrackSettingsFieldRow>
          <TrackSettingsSelectField
            label="Color by"
            value={config.colorMode}
            options={colorModes}
            labels={{ variant: "Variant type", track: "Track color" }}
            onChange={(colorMode) => updateTrack({ config: { colorMode } })}
          />
          <TrackSettingsSelectField
            label="Variant type"
            value={config.variantFilter}
            options={variantFilters}
            labels={{
              all: "All variants",
              gain: "Gains and insertions",
              loss: "Losses and deletions",
              inversion: "Inversions",
              mixed: "Gains and losses",
              other: "Other variants",
            }}
            onChange={(variantFilter) => updateTrack({ config: { variantFilter } })}
          />
          <MaxRowsField
            value={config.maxRows}
            onCommit={(maxRows) => updateTrack({ config: { maxRows } })}
          />
        </TrackSettingsFieldRow>
      </TrackSettingsSection>
      {settings.showSources !== false && (
        <TrackSettingsSection title="BigBed">
          <TrackSourceUrlField
            {...settings}
            check={(url, options) =>
              checkBigBedLayout(
                url,
                (metadata) => checkDgvLayout(metadata, config.dataset),
                options,
              )
            }
          />
        </TrackSettingsSection>
      )}
    </TrackSettingsLayout>
  );
}
