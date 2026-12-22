"use client";

import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import type {
  AnyTrackInstance,
  ReadonlyTrackInstance,
  TrackMutationResult,
  TrackSettingsComponent,
} from "@weng-lab/genomebrowser";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { SwitchField } from "../../../shared/ui/SwitchField";
import { SettingsPaneTheme } from "../../browser/components/SettingsPane";
import { trackModule } from "../../browser/trackModules";
import type { SettingsUpdate } from "../trackEdits";

/**
 * Every setting of a track, in the form its type has for a session's tracks, outside any browser.
 * While other tracks of its type are selected with it, a switch sends each change to them too.
 *
 * A title typed here waits until its field is left, or for Enter: a row that moved in a table
 * sorted by title, while it's typed, would take the cursor out of the field.
 */
export function TrackSettingsForm({
  track,
  others,
  showSources = true,
  onUpdate,
}: {
  track: AnyTrackInstance;
  /** How many other tracks of its type are selected with it. */
  others: number;
  /** Whether to show its files, for a page without fields of its own for them. */
  showSources?: boolean;
  /** Makes a change, to the other selected tracks too when `all`. */
  onUpdate: (update: SettingsUpdate, all: boolean) => TrackMutationResult;
}) {
  const [all, setAll] = useState(false);
  // Off again once there's no selection to change, rather than on for the next one.
  if (all && others === 0) setAll(false);
  const typedTitle = useRef<string>(undefined);
  const saveTitle = () => {
    const title = typedTitle.current;
    if (title === undefined) return;
    typedTitle.current = undefined;
    onUpdate({ base: { title } }, false);
  };
  const leave = useEffectEvent(saveTitle);
  useEffect(() => () => leave(), []);
  const module = trackModule(track.type);
  const Form = module?.settingsComponent as
    | TrackSettingsComponent<Record<string, unknown>>
    | undefined;
  if (!module || !Form) return null;
  return (
    <Box
      // The field's own handlers come first, and pass the title on.
      onBlur={saveTitle}
      onKeyDown={(event) => {
        if (event.key === "Enter") saveTitle();
      }}
      sx={{ display: "grid", gap: 1, minWidth: 0 }}
    >
      {others > 0 && (
        <SwitchField
          label={`Change all ${others + 1} selected tracks of this type`}
          checked={all}
          onChange={setAll}
        />
      )}
      {/* `updateForOther` leaves the other tracks alone when `signal` is set. */}
      {others > 0 && track.config.signal !== undefined && (
        <Typography variant="body2" color="text.secondary">
          The signals shown and Restore signal defaults change only this track.
        </Typography>
      )}
      <SettingsPaneTheme>
        <Form
          track={track as ReadonlyTrackInstance<Record<string, unknown>>}
          displayOptions={module.displays}
          showSources={showSources}
          updateTrack={(update) => {
            const title = onlyTitle(update);
            if (title === undefined) return onUpdate(update, all);
            typedTitle.current = title;
            return { ok: true };
          }}
        />
      </SettingsPaneTheme>
    </Box>
  );
}

/** The title a change sets, when that's all it does. */
function onlyTitle({ base, ...rest }: SettingsUpdate) {
  const { title, ...others } = base ?? {};
  return Object.keys(rest).length === 0 && Object.keys(others).length === 0 ? title : undefined;
}
