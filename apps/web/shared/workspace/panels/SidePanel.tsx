import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import { useId } from "react";
import { titleRowSx } from "../frame/layout";
import { primarySurfaceSx } from "../../ui/theme";
import { sidePanelSizes, usePanelState } from "./panelState";
import { Resizable } from "./Resizable";
import type { Side, WorkspacePanel } from "../types";

type SidePanelProps = {
  side: Side;
  /** The current page's panel on this side, if it has one. */
  panel: WorkspacePanel | undefined;
  open: boolean;
  animate: boolean;
};

/**
 * A workspace panel with persistent sizing, a title, and page-supplied content. The right
 * side shows tabs instead, in `TabbedPanel`.
 */
export function SidePanel({ side, panel, open, animate }: SidePanelProps) {
  const titleId = useId();
  const width = usePanelState((state) => (side === "left" ? state.leftWidth : state.rightWidth));
  const setWidth = usePanelState((state) => state.setWidth);
  return (
    <Resizable
      id={`${side}-panel`}
      side={side}
      open={panel !== undefined && open}
      width={width}
      onWidthChange={(width) => setWidth(side, width)}
      animate={animate}
      {...sidePanelSizes[side]}
      resizeLabel={`Resize ${side} panel`}
    >
      {panel && (
        <Box
          component="aside"
          aria-labelledby={titleId}
          sx={{
            display: "flex",
            flexDirection: "column",
            flexGrow: 1,
            minHeight: 0,
            bgcolor: "background.paper",
          }}
        >
          <Box
            sx={{
              ...titleRowSx({ clearLeft: side === "left" }),
              ...primarySurfaceSx,
            }}
          >
            {panel.icon && (
              <Box
                aria-hidden
                sx={{ display: "flex", flexShrink: 0, mr: 1, "& svg": { fontSize: 20 } }}
              >
                {panel.icon}
              </Box>
            )}
            <Typography id={titleId} variant="h6" component="h2" noWrap>
              {panel.title}
            </Typography>
          </Box>
          <Box sx={{ display: "flex", flexDirection: "column", flexGrow: 1, minHeight: 0 }}>
            {panel.children}
          </Box>
        </Box>
      )}
    </Resizable>
  );
}
