import Close from "@mui/icons-material/Close";
import Box from "@mui/material/Box";
import IconButton from "@mui/material/IconButton";
import Tab from "@mui/material/Tab";
import Tabs from "@mui/material/Tabs";
import { type KeyboardEvent, type MouseEvent, useId } from "react";
import { flushSync } from "react-dom";
import { titleRowSx } from "../frame/layout";
import { primarySurfaceSx } from "../../ui/theme";
import { sidePanelSizes, usePanelState } from "./panelState";
import { PanelToggleButton } from "./PanelToggleButton";
import { Resizable } from "./Resizable";
import type { WorkspaceTab } from "../types";

type TabbedPanelProps = {
  /** The page's main tab, which stays mounted while closed so it reopens as it was. */
  main: WorkspaceTab | undefined;
  /** The open tabs, in strip order. */
  shown: readonly WorkspaceTab[];
  active: WorkspaceTab | undefined;
  /** Whether the panel shows, which needs an open tab. */
  open: boolean;
  animate: boolean;
  onSelect: (id: string) => void;
  onClose: (id: string) => void;
  onHide: () => void;
};

/**
 * The right panel: a strip of closable tabs in its title row, like an editor's, over the
 * shown tab's content. Open tabs stay mounted while another shows, so their state survives.
 */
export function TabbedPanel({
  main,
  shown,
  active,
  open,
  animate,
  onSelect,
  onClose,
  onHide,
}: TabbedPanelProps) {
  const baseId = useId();
  const tabId = (id: string) => `${baseId}tab-${id}`;
  const panelId = (id: string) => `${baseId}panel-${id}`;
  const width = usePanelState((state) => state.rightWidth);
  const setWidth = usePanelState((state) => state.setWidth);
  const shownMain = main !== undefined && shown.includes(main);
  const mounted = main && !shownMain ? [...shown, main] : shown;

  /** Closes a tab from the keyboard, moving focus to the tab that shows next. */
  const closeFromKeyboard = (id: string) => {
    const index = shown.findIndex((tab) => tab.id === id);
    const rest = shown.filter((tab) => tab.id !== id);
    const next = id === active?.id ? rest[Math.min(index, rest.length - 1)] : active;
    flushSync(() => onClose(id));
    if (next) document.getElementById(tabId(next.id))?.focus();
  };

  return (
    <Resizable
      id="right-panel"
      side="right"
      open={open}
      width={width}
      onWidthChange={(width) => setWidth("right", width)}
      animate={animate}
      {...sidePanelSizes.right}
      resizeLabel="Resize right panel"
    >
      <Box
        component="aside"
        aria-label="Right panel"
        sx={{
          display: "flex",
          flexDirection: "column",
          flexGrow: 1,
          minHeight: 0,
          bgcolor: "background.paper",
        }}
      >
        <Box sx={{ ...titleRowSx(), ...primarySurfaceSx, pl: 0, pr: 0.5 }}>
          <Tabs
            value={active?.id ?? false}
            onChange={(_, id: string) => onSelect(id)}
            variant="scrollable"
            scrollButtons="auto"
            textColor="inherit"
            aria-label="Right panel tabs"
            slotProps={{ indicator: { sx: { bgcolor: "primary.contrastText" } } }}
            sx={{ flexGrow: 1, minWidth: 0, alignSelf: "stretch", minHeight: 0 }}
          >
            {shown.map((tab) => (
              <Tab
                key={tab.id}
                value={tab.id}
                id={tabId(tab.id)}
                aria-controls={panelId(tab.id)}
                aria-keyshortcuts="Delete"
                // A div, so the close button inside it is not a button inside a button.
                component="div"
                icon={
                  tab.icon ? (
                    <Box component="span" aria-hidden sx={{ display: "flex" }}>
                      {tab.icon}
                    </Box>
                  ) : undefined
                }
                iconPosition="start"
                label={
                  <>
                    <Box
                      component="span"
                      sx={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis" }}
                    >
                      {tab.title}
                    </Box>
                    <IconButton
                      component="span"
                      size="small"
                      // Delete closes the focused tab, so the button stays out of the tab order.
                      tabIndex={-1}
                      aria-label={`Close ${tab.title}`}
                      title={`Close ${tab.title}`}
                      onClick={(event: MouseEvent) => {
                        event.stopPropagation();
                        onClose(tab.id);
                      }}
                      sx={{ ml: 0.5, p: 0.25, color: "inherit" }}
                    >
                      <Close sx={{ fontSize: 16 }} />
                    </IconButton>
                  </>
                }
                onKeyDown={(event: KeyboardEvent) => {
                  if (event.key !== "Delete") return;
                  event.preventDefault();
                  closeFromKeyboard(tab.id);
                }}
                // A middle click closes a tab, as in an editor.
                onAuxClick={(event: MouseEvent) => {
                  if (event.button === 1) onClose(tab.id);
                }}
                sx={tabSx}
              />
            ))}
          </Tabs>
          <PanelToggleButton side="right" open onToggle={onHide} tooltipPlacement="bottom" />
        </Box>
        {mounted.map((tab) => {
          const inStrip = tab !== main || shownMain;
          return (
            <Box
              key={tab.id}
              id={panelId(tab.id)}
              role={inStrip ? "tabpanel" : undefined}
              aria-labelledby={inStrip ? tabId(tab.id) : undefined}
              hidden={tab !== active}
              sx={{
                display: tab === active ? "flex" : "none",
                flexDirection: "column",
                flexGrow: 1,
                minHeight: 0,
              }}
            >
              {tab.children}
            </Box>
          );
        })}
      </Box>
    </Resizable>
  );
}

const tabSx = {
  minHeight: 0,
  minWidth: 0,
  maxWidth: 220,
  py: 0,
  pl: 1.5,
  pr: 0.5,
  textTransform: "none",
  typography: "body2",
  flexWrap: "nowrap",
  whiteSpace: "nowrap",
  "& .MuiTab-icon": { mr: 1, "& svg": { fontSize: 18 } },
} as const;
