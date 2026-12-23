import Box from "@mui/material/Box";
import Checkbox from "@mui/material/Checkbox";
import FormControlLabel from "@mui/material/FormControlLabel";
import type { TrackSettingsProps } from "@weng-lab/genomebrowser";
import { checkBigBedLayout } from "../shared/bigBedFileChecks";
import {
  TrackBaseSettings,
  TrackRowLayoutSettings,
  TrackSettingsLayout,
  TrackSettingsNumberField,
  TrackSettingsSection,
  TrackSettingsSelectField,
  TrackSettingsUrlField,
} from "../shared/settings";
import { validateRepeatMaskerLayout } from "./layout";
import type { RepeatMaskerConfig } from "./schema";
import type { RepeatMaskerItem } from "./types";

export function RepeatMaskerSettings(
  settings: TrackSettingsProps<RepeatMaskerConfig, RepeatMaskerItem>,
) {
  const { track, updateTrack } = settings;
  const { config } = track;
  return (
    <TrackSettingsLayout>
      <TrackBaseSettings {...settings} showColor={false}>
        <TrackRowLayoutSettings {...settings} />
      </TrackBaseSettings>
      <TrackSettingsSection title="RepeatMasker">
        <TrackSettingsSelectField
          label="Annotation view"
          sx={{ mt: 1.5 }}
          value={config.view}
          options={["standard", "joined"]}
          labels={{ standard: "Standard annotations", joined: "Joined repeats" }}
          onChange={(view) => updateTrack({ config: { view } })}
        />
        <FormControlLabel
          label="Show repeat names"
          control={
            <Checkbox
              checked={config.showLabels}
              onChange={(_, showLabels) => updateTrack({ config: { showLabels } })}
            />
          }
        />
        <FormControlLabel
          label="Show strand arrows"
          control={
            <Checkbox
              checked={config.showStrandArrows}
              onChange={(_, showStrandArrows) => updateTrack({ config: { showStrandArrows } })}
            />
          }
        />
        {config.view === "standard" && track.base.display === "full" && (
          <FormControlLabel
            label="Highlight class rows on hover"
            control={
              <Checkbox
                checked={config.highlightClassOnHover}
                onChange={(_, highlightClassOnHover) =>
                  updateTrack({ config: { highlightClassOnHover } })
                }
              />
            }
          />
        )}
        {config.view === "joined" && track.base.display === "full" && (
          <FormControlLabel
            label="Show unaligned consensus extents"
            control={
              <Checkbox
                checked={config.showUnalignedExtents}
                onChange={(_, showUnalignedExtents) =>
                  updateTrack({ config: { showUnalignedExtents } })
                }
              />
            }
          />
        )}
      </TrackSettingsSection>
      <TrackSettingsSection title="Data sources and detail limit">
        {settings.showSources !== false && (
          <>
            <Box sx={{ mt: 1.5 }}>
              <TrackSettingsUrlField
                check={(url, options) =>
                  checkBigBedLayout(
                    url,
                    (metadata) => validateRepeatMaskerLayout(metadata, "standard"),
                    options,
                  )
                }
                required
                label="Standard annotations URL"
                disabled={track.source === "host"}
                value={config.sources.standard}
                onCommit={(standard) =>
                  updateTrack({ config: { sources: { ...config.sources, standard } } })
                }
              />
            </Box>
            <TrackSettingsUrlField
              check={(url, options) =>
                checkBigBedLayout(
                  url,
                  (metadata) => validateRepeatMaskerLayout(metadata, "joined"),
                  options,
                )
              }
              required
              label="Joined repeats URL"
              disabled={track.source === "host"}
              value={config.sources.joined}
              onCommit={(joined) =>
                updateTrack({ config: { sources: { ...config.sources, joined } } })
              }
            />
          </>
        )}
        <TrackSettingsNumberField
          label="Maximum region for repeat details (bp)"
          value={config.maxDetailBases}
          min={1}
          validate={(value) =>
            Number.isSafeInteger(value) && value > 0 ? undefined : "Enter a positive whole number"
          }
          onCommit={(maxDetailBases) => updateTrack({ config: { maxDetailBases } })}
        />
      </TrackSettingsSection>
    </TrackSettingsLayout>
  );
}
