# Track collections

A collection describes configured tracks for one assembly. Use it to load tracks from JSON or to offer a catalog through collection UI. Core provides the types, validation, and schema generation; the application decides which tracks to activate.

## Usage

Choose the modules your application supports and use the same list for editor tooling, validation, and the track store:

```ts
// trackModules.ts
import { bigWigModule } from "@weng-lab/genomebrowser-tracks/bigwig";

export const trackModules = [bigWigModule] as const;
```

### Author JSON

Generate an editor schema from those modules with the [schema CLI](schemaCli.md):

```sh
pnpm exec genomebrowser schema --from ./trackModules.ts#trackModules --out ./trackCollection.schema.json
```

Reference it in a collection file for module-aware completion and structural checks:

```json
{
  "$schema": "./trackCollection.schema.json",
  "version": 1,
  "assembly": "hg38",
  "id": "signals",
  "tracks": [
    {
      "type": "bigwig",
      "base": { "id": "signal", "title": "Signal" },
      "config": { "url": "YOUR_URL_HERE" }
    }
  ]
}
```

### Author TypeScript

Use `satisfies TrackCollection<typeof trackModules>` to check each track's type, display, and config against its module's creation input. Config defaults remain optional and transformations use their input types. Keep the module list specific, for example with `as const`, rather than annotating it as `AnyTrackModule[]`.

```ts
import type { TrackCollection } from "@weng-lab/genomebrowser";
import { trackModules } from "./trackModules";

const datasets = [{ id: "signal", title: "Signal", url: "YOUR_URL_HERE" }];

export const authoredCollection = {
  version: 1,
  assembly: "hg38",
  id: "signals",
  tracks: datasets.map(({ id, title, url }) => ({
    type: "bigwig" as const,
    base: { id, title },
    config: { url },
  })),
} satisfies TrackCollection<typeof trackModules>;
```

For a small collection, write the `tracks` array directly. TypeScript checks types. Runtime validation also checks non-empty strings, duplicate IDs, and metadata references.

### Validate and create tracks

Both authoring routes use the same runtime path. Here, `input` is an imported collection object, the result of `JSON.parse`, or an authored TypeScript object:

```ts
import { createTrackStore, validateTrackCollection } from "@weng-lab/genomebrowser";
import { trackModules } from "./trackModules";

const useTrackStore = createTrackStore({ modules: trackModules });
const { registry } = useTrackStore.getState();
const collection = validateTrackCollection(input, registry.modules);
const tracks = collection.tracks.map(({ type, base, config, metadata }) =>
  registry.get(type).create({ base, config, metadata }),
);
const result = useTrackStore.getState().setTracks(tracks);
if (!result.ok) throw new Error(result.error);
```

[Validation](validateTrackCollection.md) does not add tracks to a browser. Create all entries or only those your application selects, then use a [track-store action](../01-browserSetup/trackStore.md).

For collections with several module types, TypeScript may need to know which config belongs to which module. Narrow an entry by its `type` before passing its config to a specific module.

TrackSelect handles validation and selected-track creation for its supplied collections.

## TrackCollection

`TrackCollection<Modules>` describes authored input. `Modules` defaults to `readonly AnyTrackModule[]` for general collection handling. Supply `typeof trackModules` to derive a union of entries from specific modules.

| Field         | Type                  | Default  | Description                                                                                                                      |
| ------------- | --------------------- | -------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `$schema`     | `string`              | Omitted  | Non-empty schema reference for JSON editors. Core preserves it without fetching the schema.                                      |
| `version`     | `1`                   | Required | The collection format's version. A change to the format increases it, so collections saved in an earlier format can be migrated. |
| `assembly`    | `string`              | Required | Non-empty assembly identifier. Core preserves its exact spelling; the application decides whether it matches the active browser. |
| `id`          | `string`              | Required | Non-empty collection identifier. Applications combining collections must ensure unique IDs.                                      |
| `label`       | `string`              | Omitted  | Optional non-empty display name.                                                                                                 |
| `description` | `string`              | Omitted  | Optional non-empty descriptive text.                                                                                             |
| `grouping`    | `string[]`            | Omitted  | Metadata fields that group the tracks when a collection UI opens the collection, outermost first. See [grouping](#grouping).     |
| `tracks`      | Array of track inputs | Required | Authored entries in collection order. May be empty; track IDs must be unique within a validated collection.                      |

A collection does not contain chromosome lengths, viewport state, highlights, or selection mode. Its assembly ID does not perform preset lookup or alias matching. Use separate collections for different assemblies. Objects reject unknown collection-level fields.

### Track inputs

An entry contains the input needed to create a track. Create a runtime `TrackInstance` from it before adding it to a store. Creating a track copies the entry's `base`, `config`, and `metadata` as the track's starting values. From then on the track owns them: editing the track's color or metadata never changes the entry, and editing the entry never changes a track already created from it. To keep a track's current values, write a new entry from the track, as described below the field table.

Derive an entry's type from the collection when needed:

```ts
type CollectionTrack = TrackCollection<typeof trackModules>["tracks"][number];
```

Its config and display are correlated with its module type. Without a module parameter, config is `Record<string, unknown>` and the module type is `string`.

| Field      | Type                      | Default  | Description                                                                                                                                                         |
| ---------- | ------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `type`     | `string`                  | Required | Registered module type.                                                                                                                                             |
| `base`     | `TrackBaseInput`          | Required | Required ID and title, plus optional display, height, and color. See [creation input](../03-trackDefinition/trackInstances.md#trackcreateinput-and-trackbaseinput). |
| `config`   | `Record<string, unknown>` | Required | Input validated by the selected module's config schema.                                                                                                             |
| `metadata` | `TrackMetadata`           | Omitted  | Descriptive fields, kept on the created track when passed to `create`. See [TrackMetadata](../03-trackDefinition/trackInstances.md#trackmetadata).                  |

Collection entries reject `source` and interaction callbacks. Supply runtime ownership and interactions in application code during module creation.

When serializing runtime tracks, config must still satisfy the module's creation input. A transformed runtime config is not necessarily valid collection input; preserve authored values or explicitly convert them back to input form.

### Metadata columns

Entries use the same [TrackMetadata](../03-trackDefinition/trackInstances.md#trackmetadata) as runtime tracks. Entries don't need the same fields. A collection UI shows the track's title and a column for each metadata field, in the order the tracks first use them ([`trackMetadataFields`](#trackmetadatafields)), so write each entry's keys in the order the columns should appear, named as they should be labeled.

Don't use `id`, `title`, or `type` ([`builtInTrackFields`](../03-trackDefinition/trackMetadataEditor.md#builtintrackfields)) as metadata keys: a collection UI shows the track's own ID, title, and type under those names.

### Grouping

`grouping` names metadata fields, outermost first. A collection UI opens the collection grouped by them, and people can change the grouping from there. For example, `["Biosample", "Assay"]` groups tracks by biosample, then by assay within each biosample.

`validateTrackCollection` checks that each field is a metadata key of at least one track, isn't one of the built-in fields, and isn't repeated. A track may lack some grouping fields; TrackSelect groups it by the ones it has.

## trackMetadataFields

```ts
function trackMetadataFields(
  tracks: readonly { metadata?: Readonly<Record<string, unknown>> }[],
): string[];
```

Returns the metadata fields the tracks use, in the order they first appear, without the built-in fields. It accepts collection entries or runtime tracks. Collection UI uses it to choose its columns.

```ts
import { trackMetadataFields } from "@weng-lab/genomebrowser";

trackMetadataFields([
  { metadata: { Assay: "DNase-seq" } },
  { metadata: { Biosample: "heart", Assay: "ATAC-seq" } },
]);
// ["Assay", "Biosample"]
```

See [this reference area](README.md) or the [complete export index](../README.md#public-export-index) for related APIs.
