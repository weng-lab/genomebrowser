# GenomeBrowser

Render genomic tracks in a browser that follows its container automatically. Use fixed sizing when you need a specific drawing width, and `scale` to magnify or shrink the entire SVG without changing the visible genomic region.

## Usage

Install the runtime and track dependencies as shown in [Getting started](../../01-gettingStarted/01-firstBrowser.md).

```tsx
import { GenomeBrowser, createBrowserStore, createTrackStore, hg38 } from "@weng-lab/genomebrowser";
import { rulerModule } from "@weng-lab/genomebrowser-tracks/ruler";

const useBrowserStore = createBrowserStore({
  assembly: hg38,
  region: { chromosome: "chr1", start: 1_000_000, end: 1_010_000 },
});
const useTrackStore = createTrackStore({
  modules: [rulerModule],
  tracks: [rulerModule.create({ base: { id: "ruler", title: "Coordinates" }, config: {} })],
});

export function Browser() {
  return <GenomeBrowser browserStore={useBrowserStore} trackStore={useTrackStore} />;
}
```

The host must provide a layout width. In flex or grid layouts, allow the containing item to shrink with `min-width: 0`. `GenomeBrowser` measures the container itself.

## Examples

### Opt in to continuous navigation

```tsx
<GenomeBrowser engine="v2" browserStore={useBrowserStore} trackStore={useTrackStore} />
```

With `engine="v2"`, drag or scroll horizontally over the plot to pan. Scroll vertically to zoom around the pointer, or pinch to zoom around the midpoint of two touches. These gestures apply in pan mode. A quick drag can coast after release. Reduced motion disables coasting and wheel smoothing. Escape or loss of window focus cancels a gesture.

The camera moves the SVG between frames. The browser store receives one integer region when motion settles. Controls, history, and remote clients can still call `setRegion` to interrupt a gesture immediately. Changing engines recreates the data controller and reloads the visible rows.

Each row becomes interactive as its data arrives. During motion or a pending update, a previous drawing can fill the area it covers. A preview cannot receive feature clicks or keyboard activation. Unvisited regions may have uncovered areas while their data loads. A changed data source or chromosome never reuses a stale drawing. Full-browser downloads require a settled view.

Existing modules work with their normal fetch and render functions. A module may supply a [native viewport](../03-trackDefinition/defineTrackModule.md#optional-viewport) to use its own data layout and draw more detailed previews.

### Responsive magnification

Using the stores above:

```tsx
<div style={{ width: "100%", maxWidth: 1000, minWidth: 0 }}>
  <GenomeBrowser browserStore={useBrowserStore} trackStore={useTrackStore} scale={1.25} />
</div>
```

The browser stays within the available width. Its logical SVG width is the wrapper's content width divided by `scale`. For 1000 CSS pixels of content at `scale={1.25}`, the viewBox is 800 units wide. The margin and, when track sets exist, a 16-unit control gutter are subtracted from those 800 units to determine track width.

Text, controls, strokes, SVG tooltips, and track heights grow together. `scale={0.75}` makes them smaller. The genomic region stays unchanged; tracks receive the resulting logical width for rendering and data requests. Larger scales can therefore produce fewer labels or more aggregated data, depending on the track module.

Applications can keep `scale` in React state and update it from a slider or saved preference. The browser does not persist the preference.

### Fixed sizing

```tsx
const useFixedBrowserStore = createBrowserStore({
  assembly: hg38,
  region: { chromosome: "chr1", start: 1_000_000, end: 1_010_000 },
  marginWidth: 50,
  trackWidth: 750,
});

<GenomeBrowser
  browserStore={useFixedBrowserStore}
  trackStore={useTrackStore}
  sizing="fixed"
  scale={1.25}
/>;
```

The drawing is 800 logical units wide and displays at 1000 CSS pixels. At `scale={1}`, it displays at 800 pixels; at `scale={0.75}`, it displays at 600 pixels. Fixed sizing does not observe the container. The wrapper scrolls horizontally when the drawing is wider than the available space.

Outside React, `useFixedBrowserStore.getState().setTrackWidth(950)` changes the fixed track width. Inside a component, select `state.setTrackWidth` from `useFixedBrowserStore` and call that action from the control's event handler. The width excludes the margin and optional track-set gutter and is expressed in logical SVG units before scale is applied.

### Typography

The browser wrapper and its SVG tooltip portals have the `genomebrowser` class. Ordinary text inherits its font family, weight, and style. The default family is `system-ui, sans-serif`; override it with application CSS:

```css
.genomebrowser {
  font-family: Arial, sans-serif;
  font-weight: 400;
}
```

`className` adds a class to the browser wrapper, and `style` sets its inline styles. Tooltip portals are attached to the document body, so wrapper-specific classes, inline styles, and ancestor selectors do not reach them. Use `.genomebrowser` for font rules shared by the drawing and its tooltips.

Renderers retain SVG font-size attributes for their existing layout. CSS rules targeting text, such as `.genomebrowser text { font-size: 12px; }`, override those attributes. Layout does not remeasure or repack in response to font changes, so larger or wider text can overlap or be clipped. Use `scale` to enlarge text and geometry together. [TrackLabel](../04-rendererIntegration/TrackLabel.md) retains monospace text because its background sizing and truncation assume fixed-width characters. Native sequence letters retain monospace defaults and sizes that fit their base positions; sequence glyphs drawn as paths keep their renderer-controlled geometry.

## API

| Prop               | Type                      | Default        | Description                                                                                                                                                                   |
| ------------------ | ------------------------- | -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `engine`           | `"v1" \| "v2"`            | `"v1"`         | Use the default renderer or [opt in to continuous navigation](#opt-in-to-continuous-navigation) for this mount.                                                               |
| `browserStore`     | `BrowserStoreInstance`    | Required       | Stable store for assembly, region, configured fixed track width, margin, typography, selection, and highlights.                                                               |
| `trackStore`       | `TrackStoreInstance`      | Required       | Stable store for registered modules, tracks, and ordering.                                                                                                                    |
| `sizing`           | `"responsive" \| "fixed"` | `"responsive"` | Follow the wrapper's content width, or use the browser store's configured track width. Can change while mounted.                                                              |
| `scale`            | `number`                  | `1`            | Finite positive magnification factor for the entire SVG. Invalid values throw a `RangeError`. Can change while mounted.                                                       |
| `className`        | `string`                  | None           | Additional CSS class on the outer `div`, alongside `genomebrowser`.                                                                                                           |
| `style`            | `CSSProperties`           | None           | Inline styles on the outer `div`, merged after the default wrapper styles.                                                                                                    |
| `svgRef`           | `Ref<SVGSVGElement>`      | None           | Receives the browser's `<svg>` while it renders, and `null` otherwise. Pass it to [exportBrowserImage](exportBrowserImage.md) or [useBrowserDownload](useBrowserDownload.md). |
| `trackSettings`    | `TrackSettingsHost`       | None           | Shows each track's settings in your own elements instead of the built-in window. See [Track settings](#track-settings).                                                       |
| `trackSetSettings` | `TrackSetSettingsHost`    | None           | Shows each track set's settings in your own elements instead of the built-in window. See [Track-set settings](#track-set-settings).                                           |
| `featureDetails`   | `FeatureDetailsHost`      | None           | Shows the details of a feature the user selects in your own elements instead of the track's window. See [Feature details](#feature-details).                                  |

`GenomeBrowserProps`, `TrackSettingsHost`, `TrackSetSettingsHost`, and `FeatureDetailsHost` are exported from `@weng-lab/genomebrowser`.

The [browser store](browserStore.md) configures the logical gutter and fixed track width. The gutter applies in both sizing modes; the configured track width applies only to fixed sizing. Responsive measurements are local to each mounted browser and never update the store; two browsers sharing stores can have different sizes and scales.

## Accessibility

The SVG has `role="group"` and the accessible name `Genome browser`. The `scale` prop affects SVG content only. HTML settings dialogs, context menus, and application controls retain their size. Scaling the drawing does not replace browser zoom or keyboard support.

## Track controls

New browser stores default to a 24-unit left margin. Settings and top/bottom actions stack vertically on tall tracks. For rows shorter than 80 logical units (including the title), click the vertical bar's dots to open the same actions in a compact MUI popup. Escape or clicking outside closes it. The arrows move a track to the top or bottom of its current set, or the unpinned standalone order. Pinned tracks cannot move.

Start a drag anywhere on the left control bar of a standalone track or set member. Dragging over the middle half of another standalone track outlines both tracks; releasing creates a track set. The top and bottom quarters show the reorder line instead. See [track sets](trackSets.md#dragging-and-membership).

Existing explicit margins, including widths restored from saved sessions, remain unchanged. Set `marginWidth: 24` for the compact column when configuring a browser. Controls, tooltips, and popups inherit the host's MUI theme. Control hints dismiss when an interaction starts, a menu is opened, Escape is pressed, or the window loses focus, scrolls, or resizes. They return on a fresh hover or keyboard Tab focus; restored focus after activating a control does not reopen a stale hint. Individual settings forms and their dialog remain the same.

## Track row hover

Hovering the left track margin, including the color strip and track controls, highlights the row while interactions are enabled. Leaving the margin clears the highlight. The centered title and genomic data area do not activate it.

## Track context menu

Right-click a track's data area to open its context menu. `GenomeBrowser` owns the menu state internally. The menu opens above the track-set settings window and follows the host theme's modal stacking level, so overlapping actions remain clickable.

The menu shows registered display names and a remove button. Actions are disabled while browser interactions are blocked, and a successful action closes it. Clicking outside, pressing Escape, or scrolling outside the menu dismisses it. Scrolling within a tall menu keeps it open. Resizing the viewport recalculates its placement.

Opening the menu focuses its first enabled action. Use the arrow keys to move through enabled actions and Home or End to jump to either end. Escape closes the menu and returns focus to the opener. Tab and Shift+Tab close the menu and continue keyboard navigation from the opener.

## Notes

- The wrapper has a one-pixel border on each side. Responsive measurements exclude that border. Fixed drawing dimensions exclude it too; the wrapper is two CSS pixels wider and taller than the SVG when the layout does not constrain it.
- Responsive views wait for the first positive measurement before rendering or requesting track data. Once measured, hidden containers preserve the last usable width until visible again. Responsive sizing requires `ResizeObserver`.
- Track width has a minimum of one logical unit. A container narrower than the scaled margin, optional track-set gutter, and that minimum scrolls horizontally.
- Width-dependent data requests retain the runtime's brief debounce during continuous resizing or scale changes. Fixed scale changes leave logical track width unchanged and do not require a new width-dependent fetch.
- Each view owns its measurement and cleans up its observer on unmount or when switched to fixed sizing. Region and track stores survive unmounting when owned by the application.

## Track settings

A track's settings control, in its controls column or their compact popup, opens the track's settings: its module's settings form, its metadata, and **Download image**, with **Pin track** and **Remove track**. By default they open in a draggable window over the browser. While the window is open, the browser shades its track in the track's color.

Pass `trackSettings` to show them in your own layout instead, such as a side panel or tabs. The settings control then calls `onOpen` with the track's ID and opens no window. Add an element for that ID to `containers`, and the browser renders the track's settings into it. It renders them through a React portal, so they keep the browser's stores, data, and theme, and settings forms that call [useGenomeBrowser](useGenomeBrowser.md) keep working. Several tracks can show their settings at once, each in its own element. Remove an entry to close that track's settings. An entry whose track no longer exists, such as after **Remove track**, renders nothing; remove it when the track is removed. Track-set settings open in the window unless you pass [trackSetSettings](#track-set-settings). Set `shownTrackId` to the track whose settings the user sees now, such as the selected tab, and the browser shades that track as it does for the window; leave it unset while none show.

Using the stores above:

```tsx
import { useState } from "react";
import { GenomeBrowser } from "@weng-lab/genomebrowser";

export function BrowserWithSettingsPanel() {
  const [trackId, setTrackId] = useState<string>();
  const [panel, setPanel] = useState<HTMLElement | null>(null);
  const containers = new Map<string, Element>();
  if (trackId && panel) containers.set(trackId, panel);

  return (
    <div style={{ display: "flex", gap: 16 }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <GenomeBrowser
          browserStore={useBrowserStore}
          trackStore={useTrackStore}
          trackSettings={{ onOpen: setTrackId, containers, shownTrackId: trackId }}
        />
      </div>
      {trackId && (
        <aside aria-label="Track settings" style={{ width: 360 }}>
          <button type="button" onClick={() => setTrackId(undefined)}>
            Close
          </button>
          <div ref={setPanel} />
        </aside>
      )}
    </div>
  );
}
```

### Your own pane

By default, each container shows the browser's pane: **Pin track** and **Remove track** buttons over the track's settings. Pass `renderPane` to show your own pane instead, such as one built from your app's components. The browser calls it with the track's ID only while the track exists, as a component of its own, and renders the result into that track's container through the same portal, so the components below work inside it. Return your pane as a component, such as `(trackId) => <SettingsPane trackId={trackId} />`, so its hooks follow React's rules. The built-in window is unaffected.

- `TrackSettingsFields` (`{ trackId: string }`) renders the track's settings: its module's settings form, then **Metadata** and **Download image**. They sit in a fieldset that is disabled while browser interactions are blocked.
- `useTrackSettingsActions(trackId)` returns the track's pin and remove actions as `TrackSettingsActions`.

| Field                  | Type                        | Description                                                                                                                   |
| ---------------------- | --------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `title`                | `string \| undefined`       | The track's title, or `undefined` once the track is gone.                                                                     |
| `color`                | `string \| undefined`       | The track's color, or `undefined` once the track is gone.                                                                     |
| `isPinned`             | `boolean`                   | Whether the track, or the track set it belongs to, is pinned.                                                                 |
| `pinLabel`             | `string`                    | The pin action's name: **Pin track**, **Unpin track**, **Pin track set**, or **Unpin track set**.                             |
| `isInteractionBlocked` | `boolean`                   | Whether browser interactions are blocked. Disable both actions while it is `true`.                                            |
| `togglePin`            | `() => TrackMutationResult` | Pins or unpins the track. A track in a set pins or unpins the whole set. Returns the store's result, with why it did nothing. |
| `remove`               | `() => TrackMutationResult` | Removes the track and returns the store's result, with why it did nothing. Remove the track's container when it is gone.      |

Both actions do nothing while interactions are blocked, and return an `INTERACTION_BLOCKED` result; show its `error` so people know why. Both hooks must render within the browser, as `renderPane`'s result does.

```tsx
import { TrackSettingsFields, useTrackSettingsActions } from "@weng-lab/genomebrowser";

function SettingsPane({ trackId }: { trackId: string }) {
  const { title, pinLabel, isPinned, isInteractionBlocked, togglePin, remove } =
    useTrackSettingsActions(trackId);
  return (
    <section aria-label={`${title} settings`}>
      <button
        type="button"
        aria-pressed={isPinned}
        disabled={isInteractionBlocked}
        onClick={togglePin}
      >
        {pinLabel}
      </button>
      <button type="button" disabled={isInteractionBlocked} onClick={remove}>
        Remove track
      </button>
      <TrackSettingsFields trackId={trackId} />
    </section>
  );
}

// Pass it with the containers above:
// trackSettings={{ onOpen, containers, renderPane: (id) => <SettingsPane trackId={id} /> }}
```

To restyle every settings section inside your pane without changing the window, wrap the pane in a nested MUI `ThemeProvider` that overrides `GbTrackSettingsSection`. See [TrackSettingsSection](../03-trackDefinition/trackSettings.md#tracksettingssection).

## Track-set settings

Track sets use a thin left bracket with no expanded parent row. Click the bracket's three dots for settings and adjacent move-up/down actions. Right-click opens the complete menu, including pin and show/hide actions. The dialog and gutter inherit the host's MUI theme. The standard per-track settings dialog remains available. See [track sets](trackSets.md).

A track set's settings hold whether it shows, whether tracks may move into or out of it, a display mode for all its children, sorting within the set, and each child's visibility and settings. In a child's settings, an edit that applies to every track of its type applies only to the set's tracks. By default they open in a draggable window with **Remove track set** and **Close**.

Pass `trackSetSettings` to show them in your own layout instead, as [`trackSettings`](#track-settings) does for tracks. It takes `onOpen`, `containers`, and `renderPane`, which work as theirs do, by track set ID:

- The track set's settings control calls `onOpen` with its ID and opens no window.
- Add an element for that ID to `containers`, and the browser renders the track set's settings into it through a React portal. Track set IDs and track IDs are separate, so keep the two hosts' containers apart.
- An entry whose track set no longer exists, such as after **Remove track set**, renders nothing; remove it when the set is removed. Grouping gives each new set a random ID, never a removed set's, so a container keyed by ID never shows a different set. See [track sets](trackSets.md#settings-ui).
- By default, each container shows **Pin track set** and **Remove track set** buttons over the settings. Pass `renderPane` to show your own pane instead. The browser calls it with the track set's ID only while the set exists, as a component of its own.

Build your own pane from these, which must render within the browser, as `renderPane`'s result does:

- `TrackSetSettingsFields` (`{ trackSetId: string }`) renders the track set's settings, without the window's **Remove track set** and **Close**. A track set that no longer exists renders nothing.
- `useTrackSetSettingsActions(trackSetId)` returns `TrackSetSettingsActions`:

| Field                  | Type                        | Description                                                                                     |
| ---------------------- | --------------------------- | ----------------------------------------------------------------------------------------------- |
| `title`                | `string \| undefined`       | The track set's title, or `undefined` once the set is gone.                                     |
| `isPinned`             | `boolean`                   | Whether the track set is pinned.                                                                |
| `pinLabel`             | `string`                    | **Pin track set** or **Unpin track set**.                                                       |
| `isInteractionBlocked` | `boolean`                   | Whether browser interactions are blocked. Disable both actions while it is `true`.              |
| `togglePin`            | `() => TrackMutationResult` | Pins or unpins every track in the set, and returns the store's result.                          |
| `remove`               | `() => TrackMutationResult` | Removes the track set, keeping its tracks as standalone tracks, and returns the store's result. |

Both actions do nothing while interactions are blocked, and return an `INTERACTION_BLOCKED` result; show its `error` so people know why.

## Feature details

A track whose module has a `detailsComponent` can show more about a feature the user selects, such as a ClinVar variant or a gene, by clicking it, or by pressing Enter or Space on it when the track makes its features focusable. Without a host, only tracks with a window of their own, such as ClinVar's, show details. A track's [`interaction.onClick`](../04-rendererIntegration/useInteraction.md#instance-callbacks) replaces the details entirely.

Pass `featureDetails` to show them in your own layout instead, such as a side panel or tabs. `FeatureDetailsHost` takes:

| Field        | Type                           | Description                                                                                                                                                    |
| ------------ | ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `onOpen`     | `(trackId: string) => void`    | Called with the track's ID when the user selects a feature in it, instead of opening the track's window. Show that track's details and add a container for it. |
| `containers` | `ReadonlyMap<string, Element>` | The element each track's details render into, by track ID. The browser renders them through a React portal, so they keep the browser's stores and theme.       |

Each container shows its track's most recently selected feature, replacing the one before. The browser keeps the details, not the track's renderer, so they stay while the track loads new data after a zoom, and follow edits to the track. A change to what the track fetches, such as its source, replaces them with a prompt to select a feature again. Until the user selects a feature in that track, as after a reload, the container asks them to select one. An entry whose track no longer exists renders nothing; remove it when the track is removed. The browser forgets a removed track's details, and every track's when you pass another track store, so a track added later with the same ID starts with none. If a module's `detailsComponent` throws while rendering, only that container shows that details are unavailable, until the user selects another feature in the track; the error is logged with `console.error`. Track IDs are separate from track set IDs, and each host's containers are separate, so a track can show its settings and its feature details at once.

Modules declare their details with `detailsComponent` and show them through [useFeatureDetails](../04-rendererIntegration/useFeatureDetails.md).

See [this reference area](README.md) or the [complete export index](../README.md#public-export-index) for related APIs.
