# defineTrackModule

A track module defines one kind of track: how to validate its configuration, fetch its data, draw its display modes, and provide settings, tooltips, or feature details. A track instance holds the values for one row. Create several instances of the same module to use different data sources or settings.

## Usage

Use `defineTrackModule(definition)` to infer configuration, fetched data, and display types. Use `defineTrackModule<Item>()(definition)` when interactions and tooltips need a specific item type, and `defineTrackModule<Item, DetailsItem>()(definition)` when a selected feature's details take something other than the item, such as the item with a loader from the fetched data. `DetailsItem` defaults to `Item`.

This module displays regions supplied directly in its configuration:

```tsx
import { z } from "zod";
import {
  defineTrackModule,
  fetchOnChange,
  type TrackRendererProps,
  type TrackFetchContext,
} from "@weng-lab/genomebrowser";

const configSchema = z.object({
  intervals: fetchOnChange(z.array(z.object({ start: z.number(), end: z.number() }))),
});
type Config = z.output<typeof configSchema>;
type Data = Config["intervals"];

function IntervalRenderer({
  data,
  region,
  width,
  height,
  color,
}: TrackRendererProps<Config, Data>) {
  const x = (base: number) => ((base - region.start) / (region.end - region.start)) * width;
  return (
    <g>
      {data.map((interval, index) => (
        <rect
          key={index}
          x={x(interval.start)}
          y={0}
          width={Math.max(0, x(interval.end) - x(interval.start))}
          height={height}
          fill={color}
        />
      ))}
    </g>
  );
}

const intervalModule = defineTrackModule({
  type: "example-intervals",
  configSchema,
  async fetch({ track }: TrackFetchContext<Config>): Promise<Data> {
    return track.config.intervals;
  },
  render: { full: IntervalRenderer },
});

const track = intervalModule.create({
  base: { id: "intervals", title: "Intervals" },
  config: { intervals: [{ start: 100, end: 200 }] },
});
```

Register the module and add the instance to a [track store](../01-browserSetup/trackStore.md). The module's fetch function can return data without making a network request, as above.

### Definition options

| Option              | Type                                                    | Default   | Description                                                                                                                                     |
| ------------------- | ------------------------------------------------------- | --------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `type`              | `string`                                                | Required  | Identifier used to select this module. Must be unique within a registry.                                                                        |
| `configSchema`      | Zod object schema                                       | Required  | Configuration input, validation, transformations, and defaults. The module makes its top-level config object strict.                            |
| `fetch`             | `TrackFetch<Config, Data>`                              | Required  | Async function producing data for the requested track and render demand.                                                                        |
| `render`            | Map of display names to `TrackRenderer<Config, Data>`   | Required  | At least one renderer. Keys become allowed display values; blank names are rejected.                                                            |
| `createViewport`    | `() => TrackViewport<Config, ViewportData>`             | None      | Optional v2 factory for a matching fetcher and renderer set.                                                                                    |
| `defaults`          | `{ display?: string; height?: number; color?: string }` | See below | Initial base settings used when creation input omits them.                                                                                      |
| `settingsComponent` | `TrackSettingsComponent<Config, Item>`                  | None      | Complete settings form for an instance.                                                                                                         |
| `tooltipComponent`  | `TrackTooltipComponent<Item, Config>`                   | None      | SVG content shown by the runtime tooltip hook.                                                                                                  |
| `detailsComponent`  | `TrackDetailsComponent<DetailsItem, Config>`            | None      | HTML content for a selected feature's details in the host's container. See [useFeatureDetails](../04-rendererIntegration/useFeatureDetails.md). |

The optional `isRuler: boolean` definition option defaults to `false`. Set it to `true` for a coordinate ruler that can accompany other tracks in [image downloads](../01-browserSetup/useTrackDownload.md). Core uses this flag rather than a module type name.

`Config` is the schema's parsed output type. `Data` is inferred from the fetch promise.

The default display is the first renderer key. If supplied, `defaults.display` must match a key. Default height is `80` logical SVG units and default color is `"#000000"`. Put module-specific config defaults in the Zod schema. Invalid displays or base defaults throw during module definition.

### Optional viewport

[`GenomeBrowser` with `engine="v2"`](../01-browserSetup/GenomeBrowser.md#opt-in-to-continuous-navigation) calls `createViewport` lazily, once for all rows of this module in a mounted browser. Each mount owns its own instance. You can omit the factory. Core then uses the standard `fetch` and `render` pair, including existing resource, interaction, settings, and feature-detail hooks. Spreading a defined module and replacing its `fetch` or `render` also selects that standard path.

Use `TrackViewport<Config, ViewportData>` when the mounted renderer needs a different data representation. The regular `fetch` and `render` stay required for the default engine and direct callers. The viewport's private data type can differ from `Data`.

| Member                        | Contract                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `fetch`                       | Required [`TrackFetch<Config, ViewportData>`](fetchingData.md). Honor `signal` and return the data for the requested render window. Core can call this for each committed viewport, even inside a previous window.                                                                                                                                                                                                                                                                                   |
| `render`                      | Required map of [`TrackRenderer<Config, ViewportData>`](../04-rendererIntegration/trackRenderer.md), one per supported display. The display names and interaction items must match the standard module.                                                                                                                                                                                                                                                                                              |
| `paintPreview?(group, props)` | Draw synchronously into a private `SVGGElement` during movement or refinement. The second argument is `TrackRendererProps<Config, ViewportData> & { display: string; requestPaint(): void }`. `width` and `visibleRegion` describe the current plot, while `region` and `data` describe the last result. Return `true` to show this noninteractive SVG or `false` to keep the transformed drawing. Core clears the group when the layer detaches. A thrown error falls back to the original drawing. |
| `retainTracks?(configs)`      | Reconcile shared work with the rows using this module. Core passes a read-only map from track IDs to their current configs before the first fetch and when the track list changes. Hidden rows are included. When no rows remain, core calls `dispose` instead.                                                                                                                                                                                                                                      |
| `dispose?()`                  | Release timers, outstanding requests and workers when the last row of this module leaves the store or this browser disconnects.                                                                                                                                                                                                                                                                                                                                                                      |

For native renderers, `width` stays at the requested render width while the container resizes. Core scales the drawing and its hit targets together until the new projection arrives. Standard renderers continue to receive the live layout width.

Keep the preview local to its group. Core owns the renderer tree, controls, clip path, hit targets, and exported drawing. Leave `paintPreview` out if transforming the previous SVG is sufficient. When an asynchronous overview arrives, call `props.requestPaint()` to refresh active previews even if the user is holding the pointer still. Multiple requests in one frame share a single paint. Calling it does not commit a region or trigger a React render.

## TrackModule and inferred types

`TrackModule<Type, ConfigSchema, Data, Item = unknown, Display = string, DetailsItem = Item>` is the returned module contract:

| Member                        | Meaning                                                                                |
| ----------------------------- | -------------------------------------------------------------------------------------- |
| `type`                        | The module's literal identifier.                                                       |
| `displays`                    | Array of allowed display names.                                                        |
| `configSchema`                | Strict configuration schema. Parse it to validate config alone.                        |
| `createInputSchema`           | Strict creation-input schema, including base and source defaults.                      |
| `create(input, interaction?)` | Produces `TrackInstance<z.output<ConfigSchema>, Item>` with the module's literal type. |
| `validate(instance)`          | Validates an unknown runtime instance and returns the same instance type.              |
| `fetch`                       | The supplied fetch function.                                                           |
| `render`                      | Renderer map.                                                                          |
| `createViewport`              | Optional mounted implementation used internally by v2.                                 |
| `settingsComponent`           | Optional settings component.                                                           |
| `tooltipComponent`            | Optional tooltip component.                                                            |
| `detailsComponent`            | Optional feature details component.                                                    |

The returned module's `isRuler` field contains the supplied flag, defaulting to `false`. V2 uses the flag to draw an interim coordinate axis while the ruler is moving or waiting for sequence data.

`ModuleCreateInput<M>` extracts input from a module's `createInputSchema`. `ModuleInstance<M>` extracts the return type of its `validate` method. Use these to retain a particular module's config and interaction types in application code.

`AnyTrackModule` and `AnyTrackInstance` describe heterogeneous registries and track lists. The instance has `config: Record<string, unknown>`; the module exposes its callable creation/validation methods while its fetch and component values are broadly typed. `AnyTrackInteraction` is `TrackInteraction<never, never>`. Use these types for lists containing different track or module types. Use a specific module's types when defining or calling its callbacks.

## Related contracts

- [Track instances](trackInstances.md): creation input, runtime values, validation, and source ownership.
- [Fetching data](fetchingData.md): demand, resources, request triggers, and lifetime.
- [fetchOnChange](fetchOnChange.md): mark configuration used while fetching.
- [Track renderers](../04-rendererIntegration/trackRenderer.md): SVG props and coordinate systems.
- [Track settings](trackSettings.md): forms and validated mutation callbacks.
- [Interactions](../04-rendererIntegration/useInteraction.md) and [tooltips](../04-rendererIntegration/useTooltip.md): typed items and current runtime context.

See [this reference area](README.md) or the [complete export index](../README.md#public-export-index) for related APIs.
