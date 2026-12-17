# useFeatureDetails

`useFeatureDetails<DetailsItem>()` returns a `FeatureDetailsTarget<DetailsItem>` while the host passes `GenomeBrowser`'s [`featureDetails`](../01-browserSetup/GenomeBrowser.md#feature-details) and the track's module has a `detailsComponent`, and `null` otherwise. Call it inside a mounted track renderer. Outside the browser and track contexts it throws.

Give the module a `detailsComponent`, which receives the selected item and the track's [runtime context](useInteraction.md#instance-callbacks), and show an item with the target:

```tsx
import { useState } from "react";
import {
  defineTrackModule,
  useFeatureDetails,
  type TrackDetailsComponent,
} from "@weng-lab/genomebrowser";

type Point = { name: string; value: number };

const PointDetails: TrackDetailsComponent<Point, PointConfig> = ({ item, context }) => (
  <section>
    <h2>{item.name}</h2>
    <p>
      {item.value} in {context.base.title}
    </p>
  </section>
);

export function SelectablePoint({ point }: { point: Point }) {
  const details = useFeatureDetails<Point>();
  const [selected, setSelected] = useState<Point>();
  return (
    <>
      <circle r={4} onClick={() => (details ? details.show(point) : setSelected(point))} />
      {!details && selected && (
        <PointDialog point={selected} onClose={() => setSelected(undefined)} />
      )}
    </>
  );
}

export const pointModule = defineTrackModule<Point>()({
  type: "points",
  configSchema,
  fetch: fetchPoints,
  render: { full: PointRenderer },
  detailsComponent: PointDetails,
});
```

When it returns `null`, show the details yourself, such as in a dialog, or leave the feature unselectable, as other embedders expect.

## FeatureDetailsTarget

`show(item: DetailsItem): void` shows `item` with the module's `detailsComponent` in the host's container and calls the host's `onOpen` with the track's ID. It replaces the item the track showed before, and the details start afresh, even for an equal item. The browser keeps `item`, not the renderer, so the details stay while the track shows its loading state and mounts again; include anything they need from the fetched data, such as a loader, in the item.

The browser renders `detailsComponent` outside the track's renderer, within the browser's stores and theme, with `context` as of now, so it follows edits to the track's title, configuration, and metadata. Once a [fetch-affecting](../03-trackDefinition/fetchOnChange.md) configuration value changes, the selected feature may no longer be in the track's data, so the container asks the user to select a feature again, even if the value changes back. The same happens when the track is replaced by one of another type under the same ID. A `show` call for a feature the renderer drew before such a change, while the track has yet to draw its new data, does nothing.

`show` may be a different function object on later renders.

See [this reference area](README.md) or the [complete export index](../README.md#public-export-index) for related APIs.
