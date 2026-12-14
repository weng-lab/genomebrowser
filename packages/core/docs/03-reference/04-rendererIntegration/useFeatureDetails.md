# useFeatureDetails

`useFeatureDetails()` returns a `FeatureDetailsTarget` while the host passes `GenomeBrowser`'s [`featureDetails`](../01-browserSetup/GenomeBrowser.md#feature-details), and `null` otherwise. Call it inside a mounted track renderer. Outside the browser and track contexts it throws.

```tsx
import { useState } from "react";
import { useFeatureDetails } from "@weng-lab/genomebrowser";

export function SelectablePoint({ name }: { name: string }) {
  const details = useFeatureDetails();
  const [selected, setSelected] = useState<string>();
  const content = <PointDetails name={name} />;
  return (
    <>
      <circle r={4} onClick={() => (details ? details.show(content) : setSelected(name))} />
      {!details && selected && (
        <PointDialog name={selected} onClose={() => setSelected(undefined)} />
      )}
    </>
  );
}
```

When it returns `null`, show the details yourself, such as in a dialog, as other embedders expect.

## FeatureDetailsTarget

`show(content: ReactNode): void` shows `content` as this track's details in the host's container and calls the host's `onOpen` with the track's ID. It replaces the details the track showed before, and content with state of its own starts afresh. The browser keeps `content`, not the renderer, so it stays while the track shows its loading state and mounts again. Build `content` with everything it needs, such as the item and any loader from the fetched data, since it renders outside the track's renderer, within the browser's stores and theme. The element is captured when `show` runs. To follow what can change while it shows, such as the track's configuration, read it from the stores with [useGenomeBrowser](../01-browserSetup/useGenomeBrowser.md), and render a prompt to select again when the selection no longer applies.

`show` may be a different function object on later renders.

See [this reference area](README.md) or the [complete export index](../README.md#public-export-index) for related APIs.
