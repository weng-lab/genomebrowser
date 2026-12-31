import {
  ColorField,
  type TrackBaseUpdate,
  type TrackMutationResult,
  type TrackSettingsProps,
} from "@weng-lab/genomebrowser";
import { useState, type ReactNode } from "react";
import { TrackSettingsSelectField } from "./trackSettingsSelectField";
import { TrackSettingsTextField } from "./trackSettingsTextField";
import { TrackSettingsFieldRow } from "./trackSettingsFieldGrid";
import { TrackSettingsSection } from "./trackSettingsSection";

export type TrackBaseSettingsProps = {
  track: { base: TrackSettingsProps<unknown>["track"]["base"] };
  displayOptions: readonly string[];
  updateTrack: (update: { base: TrackBaseUpdate }) => TrackMutationResult;
  children?: ReactNode;
  showColor?: boolean;
};

export function TrackBaseSettings({
  track,
  displayOptions,
  updateTrack,
  children,
  showColor = true,
}: TrackBaseSettingsProps) {
  const [displayError, setDisplayError] = useState<string>();
  return (
    <TrackSettingsSection title="Track base settings">
      <TrackSettingsFieldRow>
        <TrackSettingsTextField
          label="Title"
          required
          value={track.base.title}
          validate={(title) => (title.trim() === "" ? "Enter a title." : undefined)}
          onCommit={(title) => updateTrack({ base: { title } })}
        />
        {showColor && (
          <ColorField
            label="Color"
            value={track.base.color}
            onCommit={(color) => updateTrack({ base: { color } })}
          />
        )}
      </TrackSettingsFieldRow>
      {displayOptions.length > 1 && (
        <TrackSettingsFieldRow>
          <TrackSettingsSelectField
            label="Display mode"
            value={track.base.display}
            options={displayOptions}
            error={displayError}
            onChange={(display) => {
              const result = updateTrack({ base: { display } });
              setDisplayError(result.ok ? undefined : result.error);
            }}
          />
        </TrackSettingsFieldRow>
      )}
      {children}
    </TrackSettingsSection>
  );
}
