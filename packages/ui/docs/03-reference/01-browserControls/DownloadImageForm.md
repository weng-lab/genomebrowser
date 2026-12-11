# DownloadImageForm

> **Experimental.** This form uses the experimental `useBrowserDownload` hook from `@weng-lab/genomebrowser` and may change.

`DownloadImageForm` is the form inside [`DownloadImageDialog`](DownloadImageDialog.md), for applications that place it in their own panel or dialog. It downloads every track and highlight in the current region as one SVG or PNG image. Pass the browser store and the `svgRef` given to the same `GenomeBrowser`.

## Usage

```tsx
import { useRef } from "react";
import { GenomeBrowser, createBrowserStore, createTrackStore, hg38 } from "@weng-lab/genomebrowser";
import { DownloadImageForm } from "@weng-lab/genomebrowser-ui";

const useBrowserStore = createBrowserStore({
  assembly: hg38,
  region: { chromosome: "chr12", start: 53_372_922, end: 53_423_700 },
});

const useTrackStore = createTrackStore({ modules: [] });

export function BrowserWithDownloadPanel() {
  const svgRef = useRef<SVGSVGElement>(null);

  return (
    <div style={{ display: "flex", gap: 16 }}>
      <GenomeBrowser browserStore={useBrowserStore} trackStore={useTrackStore} svgRef={svgRef} />
      <aside style={{ width: 320 }}>
        <DownloadImageForm browserStore={useBrowserStore} svgRef={svgRef} />
      </aside>
    </div>
  );
}
```

The form stays in place after a download, so people can download the view again in another format. It confirms each download with **Downloaded SVG image.** or **Downloaded PNG image.** and clears a typed file name, which belongs to one download. The confirmation goes away once the format, resolution, contents, file name, or browser region changes, since the next download would be a different image. A download that finishes after the region changed shows no confirmation.

## Examples

### Keep choices between showings

The form reads `defaultChoices` once, when it mounts. To offer the last choices again in a form that unmounts between showings, keep them in the component that shows it, with `onChoicesChange`, and pass them back, as `DownloadImageDialog` does:

```tsx
import { useState, type RefObject } from "react";
import Button from "@mui/material/Button";
import type { BrowserStoreInstance } from "@weng-lab/genomebrowser";
import { DownloadImageForm, type DownloadImageChoices } from "@weng-lab/genomebrowser-ui";

type DownloadPanelProps = {
  browserStore: BrowserStoreInstance;
  svgRef: RefObject<SVGSVGElement | null>;
};

export function DownloadPanel({ browserStore, svgRef }: DownloadPanelProps) {
  const [open, setOpen] = useState(false);
  // Outlives the form, which unmounts while closed.
  const [choices, setChoices] = useState<DownloadImageChoices>();

  if (!open) return <Button onClick={() => setOpen(true)}>Download image</Button>;
  return (
    <DownloadImageForm
      browserStore={browserStore}
      svgRef={svgRef}
      defaultChoices={choices}
      onChoicesChange={setChoices}
      onDownloaded={() => setOpen(false)}
      onCancel={() => setOpen(false)}
    />
  );
}
```

## API

### DownloadImageFormProps

| Prop              | Type                                      | Default                         | Description                                                                                                                                               |
| ----------------- | ----------------------------------------- | ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `browserStore`    | `BrowserStoreInstance`                    | Required                        | Store of the browser to capture.                                                                                                                          |
| `svgRef`          | `RefObject`                               | Required                        | The ref passed to the browser's `svgRef` prop.                                                                                                            |
| `defaultChoices`  | `DownloadImageChoices`                    | SVG, 2×, titles and ruler shown | The choices the form starts with. Read once, when the form mounts.                                                                                        |
| `onChoicesChange` | `(choices: DownloadImageChoices) => void` | None                            | Called with all choices whenever one changes.                                                                                                             |
| `onDownloaded`    | `() => void`                              | None                            | Called after the browser starts downloading an image. Not called when the download fails.                                                                 |
| `onCancel`        | `() => void`                              | None                            | Shows a **Cancel** button that calls it. Without it, the form has no Cancel button.                                                                       |
| `closing`         | `boolean`                                 | `false`                         | Set while the host is closing the form but still shows it, such as during a dialog's closing animation. A download that has not started yet is abandoned. |

### DownloadImageChoices

| Field           | Type             | Description                                         |
| --------------- | ---------------- | --------------------------------------------------- |
| `format`        | `"svg" \| "png"` | The image format.                                   |
| `scale`         | `1 \| 2 \| 3`    | PNG resolution as a multiple of the browser's size. |
| `includeTitles` | `boolean`        | Whether the image shows each track's title.         |
| `includeRuler`  | `boolean`        | Whether the image includes coordinate ruler tracks. |

The fields and their behavior match [`DownloadImageDialog`](DownloadImageDialog.md#behavior): the **File name** field shows the default name as its placeholder and starts empty each time the form mounts and after each download, **Download** is disabled while tracks load, and failures appear above the buttons. Unmounting the form before an image is ready abandons it.

## Accessibility

Each option group has a visible label, and progress is announced as a status.

## Related reference

[Back to browser controls](README.md) · [UI API reference](../README.md)
