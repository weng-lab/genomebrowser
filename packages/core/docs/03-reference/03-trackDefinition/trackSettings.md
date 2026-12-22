# Track settings

Supply `settingsComponent` when a module needs an editable settings form. Core mounts the form in the track's settings and supplies validated callbacks for changing tracks. The settings open in core's 550-pixel window, or in the host's own element when it passes `trackSettings` to [GenomeBrowser](../01-browserSetup/GenomeBrowser.md#track-settings), such as a side panel about 300 pixels wide, so lay the form out to fit both.

## Usage

This form edits the track title through the callback provided by the browser:

```tsx
import { useState } from "react";
import type { TrackSettingsProps } from "@weng-lab/genomebrowser";

type Config = { url: string };

export function SignalSettings({ track, updateTrack }: TrackSettingsProps<Config>) {
  const [error, setError] = useState<string | null>(null);
  return (
    <div>
      <label>
        Track title
        <input
          value={track.base.title}
          onChange={(event) => {
            const result = updateTrack({ base: { title: event.target.value } });
            setError(result.ok ? null : result.error);
          }}
        />
      </label>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
```

Set `settingsComponent: SignalSettings` in a module whose parsed config matches `Config`. This example commits each valid edit immediately; an empty title is rejected and the existing title remains. Add controls for other base and config fields as needed.

## Settings

`TrackSettingsComponent<Config, InteractionItem>` is a React component accepting `TrackSettingsProps<Config, InteractionItem>`:

| Prop                 | Type                                                                                                                                     | Default  | Description                                                                                                                                                |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- | -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `track`              | `ReadonlyTrackInstance<Config, InteractionItem>`                                                                                         | Required | The track instance with its current settings and callbacks.                                                                                                |
| `displayOptions`     | `readonly string[]`                                                                                                                      | Required | Registered renderer names.                                                                                                                                 |
| `updateTrack`        | `(update: TrackUpdate<Config, InteractionItem>) => TrackMutationResult`                                                                  | Required | Applies a shallow patch to this instance. Its ID is already bound.                                                                                         |
| `updateTracksOfType` | `(createUpdate: (track: ReadonlyTrackInstance<Config, InteractionItem>) => TrackUpdate<Config, InteractionItem>) => TrackMutationResult` | None     | Computes patches for every current same-type track, validates the resulting batch, and commits it atomically. Absent where the form edits one track alone. |
| `showSources`        | `boolean`                                                                                                                                | `true`   | Whether to show the track's files. A host that edits them next to the form passes `false`.                                                                 |

The module supplies the complete form, including base controls. The browser opens the form in a dialog. Check mutation results to explain rejected edits in the form. Keep batch-update callbacks free of side effects because validation can reject the batch.

Every track has a settings button. The download section uses MUI buttons and an unchecked **Include ruler** checkbox; the checkbox requires a displayed ruler. The shared dialog supplies a [Metadata section](trackMetadataEditor.md#in-the-track-settings-dialog) and SVG and PNG [image downloads](../01-browserSetup/useTrackDownload.md) for every track, even when the module has no `settingsComponent`. Use native form elements to group custom controls, or the reusable MUI settings controls supplied by the tracks package.

## Mutation behavior

Both callbacks return [TrackMutationResult](../01-browserSetup/trackStore.md#mutation-results). Successful changes commit synchronously and do not wait for fetching or rendering. `updateTrack` uses the store's [shallow patch rules](../01-browserSetup/trackStore.md#trackupdate-and-trackbaseupdate).

`updateTracksOfType` computes one patch for each same-type instance and validates the entire replacement list, including unchanged instances of other types. A rejected batch leaves all tracks unchanged.

Unexpected exceptions from a patch callback or custom schema code propagate.

The browser supplies every prop in the table except `showSources`. `InteractionItem` defaults to `unknown`. Use `track.source` when your form needs to distinguish host-owned sources from user-editable sources; core does not identify or protect source config fields. Hosted controls sit inside a disabled fieldset while browser interactions are blocked. The callbacks also return `INTERACTION_BLOCKED` during that period.

## Forms outside a browser

An application can render a module's `settingsComponent` itself, as in an editor for tracks that aren't in a browser yet. Pass the track, `displayOptions`, and an `updateTrack` that stores the patch. Leave out `updateTracksOfType`, and hide any "apply to all" control in your form when it is absent. [useHasGenomeBrowser](../01-browserSetup/useGenomeBrowser.md#outside-a-browser) tells a form whether it can call `useGenomeBrowser`. First-party forms work this way, and leave out controls that only a browser can apply.

## TrackSettingsPanel

`<TrackSettingsPanel trackId={id} scopeTrackIds={childIds} />` mounts the registered module's existing settings form inside the hosting browser. Core uses it inside the built-in track and track-set settings dialogs. It must render within the hosting browser context. It subscribes to that track's current instance and binds its validated mutation callbacks.

`trackId: string` is required. `scopeTrackIds?: readonly string[]` limits `updateTracksOfType` to matching IDs of that type; without it, the batch covers all same-type tracks. A single `updateTrack` remains bound to `trackId`. Unknown tracks or modules without a settings form render no panel. The panel supplies no dialog, download controls or disabled fieldset; the host owns presentation and disabled styling. Mutation callbacks still enforce the browser's interaction gate.

## TrackSettingsSection

`<TrackSettingsSection title="Source">…</TrackSettingsSection>` groups related settings under a visible legend, in a fieldset. Core's **Metadata** and **Download image** sections use it, and the tracks package re-exports it for module forms, so one theme override restyles every section of a track's settings.

| Prop         | Type        | Default     | Description                                                          |
| ------------ | ----------- | ----------- | -------------------------------------------------------------------- |
| `title`      | `string`    | Required    | The visible legend, which also names the section.                    |
| `children`   | `ReactNode` | Required    | The section's controls.                                              |
| `aria-label` | `string`    | The `title` | The section's accessible name, when it should differ from the title. |

By default, a section has a thin divider-colored border with rounded corners, a `subtitle2` legend, and 10-pixel spacing between its children. Restyle it through the MUI theme's `GbTrackSettingsSection` component: `root` is the fieldset and `title` is the legend.

```tsx
import { createTheme } from "@mui/material/styles";

const settingsTheme = createTheme({
  components: {
    GbTrackSettingsSection: {
      styleOverrides: {
        root: { border: 0, padding: 0 },
        title: ({ theme }) => ({ ...theme.typography.subtitle1, padding: 0 }),
      },
    },
  },
});
```

The override applies wherever the theme reaches. To restyle sections only in your own settings pane, provide the theme there with a nested `ThemeProvider`, as described in [Your own pane](../01-browserSetup/GenomeBrowser.md#your-own-pane).

See [this reference area](README.md) or the [complete export index](../README.md#public-export-index) for related APIs.
