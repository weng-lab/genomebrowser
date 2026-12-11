import Add from "@mui/icons-material/Add";
import Close from "@mui/icons-material/Close";
import Box from "@mui/material/Box";
import Tab from "@mui/material/Tab";
import Tabs from "@mui/material/Tabs";
import Tooltip from "@mui/material/Tooltip";
import { type ComponentProps, type KeyboardEvent, type MouseEvent, useId, useRef } from "react";
import { flushSync } from "react-dom";
import { titleRowSx } from "../frame/layout";
import { onPrimaryStateSx, primarySurfaceSx, visuallyHidden } from "../../ui/theme";
import { IconButton } from "../../ui/IconButton";
import { sidePanelSizes, usePanelState } from "./panelState";
import { Resizable } from "./Resizable";
import { TabIdProvider } from "./tabMemory";
import type { WorkspaceTab } from "../types";

type TabbedPanelProps = {
  /**
   * The page's main tab, which stays mounted while closed so it reopens as it was. Without one,
   * the page offers no tabs and the panel renders nothing.
   */
  main: WorkspaceTab | undefined;
  /** The open tabs, in strip order. */
  shown: readonly WorkspaceTab[];
  active: WorkspaceTab | undefined;
  /** Whether the panel shows, which needs an open tab. */
  open: boolean;
  animate: boolean;
  onSelect: (id: string) => void;
  onClose: (id: string) => void;
  /** Opens the launcher, or shows it if it is already open. */
  onNewTab: () => void;
};

/**
 * The right panel: a compact strip of closable tabs in its title row over the shown tab's
 * content. Inactive tabs shrink to their icon, so many fit in a narrow panel. Open tabs stay
 * mounted while another shows, so their state survives. The header's right panel toggle sits
 * over the row's right end.
 */
export function TabbedPanel({
  main,
  shown,
  active,
  open,
  animate,
  onSelect,
  onClose,
  onNewTab,
}: TabbedPanelProps) {
  const baseId = useId();
  const tabId = (id: string) => `${baseId}tab-${id}`;
  const panelId = (id: string) => `${baseId}panel-${id}`;
  const width = usePanelState((state) => state.rightWidth);
  const setWidth = usePanelState((state) => state.setWidth);
  const shownMain = main !== undefined && shown.includes(main);
  // Panels mount in a fixed order, not the strip's, so closing or moving a tab never moves
  // another's content in the page, which would lose its scroll position.
  const mounted = [...(main && !shownMain ? [...shown, main] : shown)].sort((a, b) =>
    a.id < b.id ? -1 : a.id > b.id ? 1 : 0,
  );

  const strip = useRef<HTMLDivElement>(null);
  const panels = useRef<HTMLDivElement>(null);

  /**
   * Closes a tab from the keyboard or its close button and focuses the tab that shows next,
   * rather than leaving focus on the page body. Closing the last tab hides the panel, and
   * hiding moves focus out of it.
   */
  const closeAndFocusNext = (id: string) => {
    flushSync(() => onClose(id));
    strip.current?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus();
  };
  /** Opens the launcher and moves focus to its first entry, so the keyboard can pick one. */
  const newTab = () => {
    flushSync(onNewTab);
    panels.current
      ?.querySelector<HTMLElement>('[role="tabpanel"]:not([inert]) [role="menuitem"]')
      ?.focus();
  };

  // A page with no right tabs has no right panel, so nothing can show the launcher.
  if (main === undefined) return null;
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
        <Box sx={{ ...titleRowSx({ clearRight: true }), ...primarySurfaceSx, pl: 0 }}>
          <Tabs
            ref={strip}
            value={active?.id ?? false}
            onChange={(_, id: string) => onSelect(id)}
            variant="scrollable"
            scrollButtons="auto"
            textColor="inherit"
            aria-label="Right panel tabs"
            // The selected tab draws its own inset underline.
            slotProps={{ indicator: { sx: { display: "none" } } }}
            // The strip is as wide as its tabs, so the new tab button follows the last one.
            sx={{
              flex: "0 1 auto",
              minWidth: 0,
              alignSelf: "stretch",
              minHeight: 0,
              pl: 0.5,
              "& .MuiTabs-list": { gap: 0.25, height: "100%" },
            }}
          >
            {shown.map((tab) => {
              const selected = tab === active;
              return (
                <CompactTab
                  key={tab.id}
                  value={tab.id}
                  // Inactive tabs show only their icon, so the tooltip names them.
                  tooltip={selected ? "" : tab.title}
                  id={tabId(tab.id)}
                  aria-controls={panelId(tab.id)}
                  aria-keyshortcuts="Delete Backspace"
                  icon={
                    <Box component="span" aria-hidden sx={{ display: "flex" }}>
                      {tab.icon}
                    </Box>
                  }
                  iconPosition="start"
                  label={
                    <>
                      <Box component="span" sx={selected ? titleSx : visuallyHidden}>
                        {tab.title}
                      </Box>
                      {selected && (
                        // A pointer target only, so the tab holds no control of its own: the
                        // keyboard closes the focused tab with Delete, which the tab announces.
                        <Box
                          component="span"
                          aria-hidden
                          title={`Close ${tab.title}`}
                          onClick={(event: MouseEvent) => {
                            event.stopPropagation();
                            closeAndFocusNext(tab.id);
                          }}
                          sx={closeSx}
                        >
                          <Close sx={{ fontSize: 16 }} />
                        </Box>
                      )}
                    </>
                  }
                  onKeyDown={(event: KeyboardEvent) => {
                    // Backspace too: a Mac keyboard's delete key sends it.
                    if (event.key !== "Delete" && event.key !== "Backspace") return;
                    event.preventDefault();
                    // Holding the key closes one tab, not each tab that takes focus after it.
                    if (event.repeat) return;
                    closeAndFocusNext(tab.id);
                  }}
                  // A middle click closes a tab, as in an editor. Focus moves to the next tab
                  // only when the closed tab or its panel held it, so a middle click from
                  // elsewhere on the page leaves focus where it was.
                  onAuxClick={(event: MouseEvent<HTMLElement>) => {
                    if (event.button !== 1) return;
                    const holdsFocus = (element: Element | null) =>
                      element?.contains(document.activeElement) ?? false;
                    if (
                      holdsFocus(event.currentTarget) ||
                      holdsFocus(document.getElementById(panelId(tab.id)))
                    ) {
                      closeAndFocusNext(tab.id);
                    } else {
                      onClose(tab.id);
                    }
                  }}
                />
              );
            })}
          </Tabs>
          <IconButton label="New tab" tooltip size="small" onClick={newTab} sx={{ ml: 0.25 }}>
            <Add sx={{ fontSize: 20 }} />
          </IconButton>
        </Box>
        <Box ref={panels} sx={{ position: "relative", flexGrow: 1, minHeight: 0 }}>
          {mounted.map((tab) => {
            const inStrip = tab !== main || shownMain;
            const showing = tab === active;
            return (
              <Box
                key={tab.id}
                id={panelId(tab.id)}
                role={inStrip ? "tabpanel" : undefined}
                aria-labelledby={inStrip ? tabId(tab.id) : undefined}
                inert={!showing}
                // Tabs that do not show are stacked out of sight but stay laid out, so they keep
                // their scroll position and can still scroll, as the chat does to a new reply.
                sx={{
                  position: "absolute",
                  inset: 0,
                  display: "flex",
                  flexDirection: "column",
                  visibility: showing ? "visible" : "hidden",
                }}
              >
                <TabIdProvider value={tab.id}>{tab.children}</TabIdProvider>
              </Box>
            );
          })}
        </Box>
      </Box>
    </Resizable>
  );
}

type CompactTabProps = ComponentProps<typeof Tab> & { tooltip: string };

/**
 * A tab in the compact strip: icon only until selected, then icon, title, and close button,
 * with an inset underline. `Tabs` passes its selection props through to the `Tab`.
 */
function CompactTab({ tooltip, ...props }: CompactTabProps) {
  return (
    <Tooltip title={tooltip} placement="bottom" describeChild>
      <Tab {...props} sx={tabSx} />
    </Tooltip>
  );
}

const closeSx = {
  display: "inline-flex",
  ml: 0.5,
  p: 0.25,
  borderRadius: "50%",
  cursor: "pointer",
  // The strip's own buttons get this tint from its navy surface; this target is not a button.
  "&:hover": onPrimaryStateSx,
} as const;

const titleSx = { minWidth: 0, overflow: "hidden", textOverflow: "ellipsis" } as const;

const tabSx = {
  minHeight: 0,
  minWidth: 0,
  maxWidth: 220,
  py: 0,
  px: 1.25,
  textTransform: "none",
  typography: "body2",
  flexWrap: "nowrap",
  whiteSpace: "nowrap",
  opacity: 0.72,
  "&:hover": { opacity: 1 },
  "& .MuiTab-icon": { m: 0, "& svg": { fontSize: 18 } },
  "&.Mui-selected": {
    opacity: 1,
    fontWeight: 500,
    pl: 1.5,
    pr: 0.5,
    "& .MuiTab-icon": { mr: 1 },
    "&::after": {
      content: '""',
      position: "absolute",
      left: 10,
      right: 10,
      bottom: 0,
      height: 3,
      borderRadius: "3px 3px 0 0",
      bgcolor: "secondary.light",
    },
  },
} as const;
