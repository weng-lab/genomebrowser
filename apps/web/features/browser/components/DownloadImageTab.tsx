"use client";

import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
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
  return (
    <Box sx={{ p: 2, flex: 1, minHeight: 0, overflow: "auto" }}>
      {stores ? (
        <DownloadImageForm browserStore={stores.useBrowserStore} svgRef={svgRef} />
      ) : (
        <Typography variant="body2" color="text.secondary">
          Open a session to download its browser as an image.
        </Typography>
      )}
    </Box>
  );
}
