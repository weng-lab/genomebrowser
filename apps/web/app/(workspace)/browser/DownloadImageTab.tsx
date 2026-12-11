"use client";

import Box from "@mui/material/Box";
import { DownloadImageForm, type DownloadImageChoices } from "@weng-lab/genomebrowser-ui";
import { useTabMemory } from "../../../shared/workspace/panels/tabMemory";
import { useBrowserSvgRef } from "../../../features/browser/BrowserSvg";
import { useSession } from "../../../features/sessions/SessionProvider";

/**
 * The right panel tab that downloads the open session's browser as an image. It stays open
 * after a download, so the user can download the view again in another format, and reopening
 * it keeps the format, resolution, and contents chosen last. The browser page offers it only
 * while a session is open and closes it when the session changes.
 */
export function DownloadImageTab() {
  const svgRef = useBrowserSvgRef();
  const browserStore = useSession((session) => session.active?.stores.useBrowserStore);
  const [choices, setChoices] = useTabMemory<DownloadImageChoices | undefined>(undefined);
  if (!browserStore) return null;
  return (
    <Box sx={{ p: 2, flex: 1, minHeight: 0, overflow: "auto" }}>
      <DownloadImageForm
        browserStore={browserStore}
        svgRef={svgRef}
        defaultChoices={choices}
        onChoicesChange={setChoices}
      />
    </Box>
  );
}
