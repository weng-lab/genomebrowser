"use client";

import Box from "@mui/material/Box";
import { DownloadImageForm } from "@weng-lab/genomebrowser-ui";
import { useSession } from "../../sessions/SessionProvider";
import { useBrowserSvgRef } from "../BrowserSvg";

/**
 * The right panel tab that downloads the open session's browser as an image. It stays open
 * after a download, so the user can download the view again in another format.
 */
export function DownloadImageTab() {
  const stores = useSession((session) => session.active?.stores);
  const svgRef = useBrowserSvgRef();
  // The tab opens from the browser's toolbar and closes when the open session changes, so
  // a session is open whenever it shows.
  if (!stores) return null;
  return (
    <Box sx={{ p: 2, flex: 1, minHeight: 0, overflow: "auto" }}>
      <DownloadImageForm browserStore={stores.useBrowserStore} svgRef={svgRef} />
    </Box>
  );
}
