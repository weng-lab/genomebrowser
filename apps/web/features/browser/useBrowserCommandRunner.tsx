"use client";

import { useCallback, useState } from "react";
import type { ReactNode } from "react";
import { exportBrowserImage, getDefaultImageFilename } from "@weng-lab/genomebrowser";
import type { BrowserImage, GenomeBrowserStores } from "@weng-lab/genomebrowser";
import { runBrowserCommands } from "../../platform/commands";
import type { CommandRunner } from "../../platform/commands";
import { useBrowserSvgRef } from "./BrowserSvg";
import { browserCommands } from "./commands";
import type { BrowserCommandApp } from "./commands";
import { ImagePreviewDialog } from "./components/ImagePreviewDialog";
import { addTracksFromUrls } from "./urlTracks";

export type BrowserCommandRunnerFactory = (stores: GenomeBrowserStores) => CommandRunner;

/**
 * Provides a `CommandRunner` factory for browser-targeted commands (`export_image`,
 * `add_tracks_from_urls`) along with the `ImagePreviewDialog` that displays exported
 * images until the user closes or downloads them.
 */
export function useBrowserCommandRunner(): {
  createRunner: BrowserCommandRunnerFactory;
  dialog: ReactNode;
} {
  const svgRef = useBrowserSvgRef();
  // The image stays while the preview animates closed, then is released.
  const [preview, setPreview] = useState<{ image: BrowserImage; open: boolean } | null>(null);

  const createRunner = useCallback<BrowserCommandRunnerFactory>(
    (stores) => {
      const app: BrowserCommandApp = {
        stores,
        exportImage: (format, { filename, ...options }, signal) =>
          exportBrowserImage(
            svgRef.current,
            format,
            {
              ...options,
              filename:
                filename?.trim() ||
                getDefaultImageFilename(stores.useBrowserStore.getState().region),
            },
            signal,
          ),
        showImage: (image) => setPreview({ image, open: true }),
        addTracksFromUrls: (requests, signal) =>
          addTracksFromUrls(stores.useTrackStore, requests, signal),
      };
      return (message, context) => runBrowserCommands(browserCommands, app, message, context);
    },
    [svgRef],
  );

  const dialog = (
    <ImagePreviewDialog
      image={preview?.image ?? null}
      open={preview?.open ?? false}
      onClose={() => setPreview((current) => current && { ...current, open: false })}
      // A new export can open while the previous one animates closed; keep it.
      onExited={() => setPreview((current) => (current?.open ? current : null))}
    />
  );

  return { createRunner, dialog };
}
