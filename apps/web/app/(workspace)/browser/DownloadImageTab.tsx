"use client";

import { DownloadImageForm, type DownloadImageChoices } from "@weng-lab/genomebrowser-ui";
import { useTabMemory } from "../../../shared/workspace/panels/tabMemory";
import { useBrowserSvgRef } from "../../../features/browser/BrowserSvg";
import { BrowserToolTab } from "./BrowserToolTab";

/**
 * The right panel tab that downloads the open session's browser as an image. It stays open
 * after a download, so the user can download the view again in another format, and reopening
 * it keeps the format, resolution, and contents chosen last.
 */
export function DownloadImageTab() {
  const svgRef = useBrowserSvgRef();
  const [choices, setChoices] = useTabMemory<DownloadImageChoices | undefined>(undefined);
  return (
    <BrowserToolTab>
      {(stores) => (
        <DownloadImageForm
          browserStore={stores.useBrowserStore}
          svgRef={svgRef}
          defaultChoices={choices}
          onChoicesChange={setChoices}
        />
      )}
    </BrowserToolTab>
  );
}
