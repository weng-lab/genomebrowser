"use client";

import Box from "@mui/material/Box";
import Divider from "@mui/material/Divider";
import { type Hotkey, useHotkey } from "@tanstack/react-hotkeys";
import { usePathname } from "next/navigation";
import { type ReactNode, useContext, useRef, useSyncExternalStore } from "react";
import { Header } from "./frame/Header";
import { useShownLeftPanel } from "./navigation";
import { PageTitleRow } from "./frame/PageTitleRow";
import { PanelButton } from "./panels/PanelButton";
import { PanelToggleButton } from "./panels/PanelToggleButton";
import {
  KeepTabProvider,
  OpenTabProvider,
  ShownTabProvider,
  useRightTabs,
} from "./panels/rightTabs";
import { SidePanel } from "./panels/SidePanel";
import { TabbedPanel } from "./panels/TabbedPanel";
import { TabMemoryProvider } from "./panels/tabMemory";
import { WorkspaceTitleContext } from "./title";
import { useTransitionEnabled } from "./useTransitionEnabled";
import { usePanelState } from "./panels/panelState";
import type { WorkspacePanel, WorkspaceTab } from "./types";

export type WorkspacePageProps = {
  /** The page's name, which starts the title row's breadcrumbs unless the workspace has a heading. */
  title: string;
  subtitle?: ReactNode;
  /** Shown at the title row's right end, after the workspace's actions and before the right panel's button. */
  actions?: ReactNode;
  /**
   * The left panel, or panels with ids that navigation entries choose between. Until an entry
   * chooses one, the panel of the first entry for this page shows, or the first panel when no
   * entry names one.
   */
  left?: WorkspacePanel | readonly WorkspacePanel[];
  /**
   * The tabs the right panel can show. The panel starts hidden, and the header's toggle shows
   * it on the launcher, which lists these. Only open tabs show: content inside the page opens
   * one with `useOpenTab`. The first is the page's main tab: the title row's button shows it,
   * and its content stays mounted from the start, so it keeps working while the tab is closed
   * and reopens as it was.
   */
  right?: readonly WorkspaceTab[];
  /**
   * Builds a right panel tab the page does not list, from the id `useOpenTab` opened, such as
   * `settings/<trackId>` for one track's settings. Return nothing once what it shows is gone,
   * and the tab drops out. The launcher offers only `right`.
   */
  rightTab?: (id: string) => WorkspaceTab | undefined;
  /**
   * What the right panel's tabs belong to, such as the open session. This browser saves each
   * scope's open tabs, their order, the shown tab, whether the panel shows, and what tabs kept
   * with `useTabMemory`. When the scope changes, the new scope's saved tabs replace the old
   * one's, after a reload too; a scope with nothing saved keeps only the main tab open. Without
   * a scope, nothing is saved.
   */
  rightScope?: string;
  /**
   * The main area's background: the tinted workspace surface that cards sit on, by default, or
   * the plain page background for content drawn without cards, such as a table.
   */
  surface?: "tinted" | "plain";
  children: ReactNode;
};

const subscribeNever = () => () => {};

/** Panel toggle shortcuts shared by the hotkey bindings and header toggle buttons. */
const panelHotkeys = {
  left: { hotkey: "Control+B", name: "Toggle left panel", group: "Workspace" },
  right: { hotkey: "Control+Alt+B", name: "Toggle right panel", group: "Workspace" },
} as const satisfies Record<"left" | "right", { hotkey: Hotkey; name: string; group: string }>;

/** The title row's heading, the workspace's, and its actions: the workspace's, then the page's. */
function useWorkspaceTitle(pageActions: ReactNode) {
  const { heading, actions, banner } = useContext(WorkspaceTitleContext);
  return {
    heading,
    banner,
    actions: (actions || pageActions) && (
      <>
        {actions}
        {pageActions}
      </>
    ),
  };
}

/**
 * `scope` once the page has hydrated, and nothing before. Only the browser has saved tabs, so
 * the right panel reads them only after the render that must match the server's.
 */
function useHydratedScope(scope: string | undefined): string | undefined {
  return useSyncExternalStore(
    subscribeNever,
    () => scope,
    () => undefined,
  );
}

export function WorkspacePage({
  title,
  subtitle,
  actions: pageActions,
  left,
  right,
  rightTab,
  rightScope,
  surface = "tinted",
  children,
}: WorkspacePageProps) {
  const { heading, actions, banner } = useWorkspaceTitle(pageActions);
  const leftOpen = usePanelState((state) => state.leftOpen);
  const shownLeftId = useShownLeftPanel();
  const toggle = usePanelState((state) => state.toggle);
  const toggleLeft = () => toggle("left");
  // Hiding the right panel from inside it moves focus to the main tab's button.
  const mainButton = useRef<HTMLButtonElement>(null);
  const scope = useHydratedScope(rightScope);
  const tabs = useRightTabs(right ?? [], {
    scope,
    returnFocus: () => mainButton.current?.focus(),
    build: rightTab,
  });
  const { main } = tabs;
  const mainShown = tabs.visible && tabs.active === main;
  const transitionEnabled = useTransitionEnabled(usePathname());
  const leftPanels = left === undefined ? [] : "children" in left ? [left] : left;
  const shownLeft: WorkspacePanel | undefined =
    leftPanels.find(({ id }) => id === shownLeftId) ?? leftPanels[0];
  useHotkey(panelHotkeys.left.hotkey, toggleLeft, {
    enabled: shownLeft !== undefined,
    ignoreInputs: true,
    requireReset: true,
    preventDefault: true,
    stopPropagation: true,
    meta: { name: panelHotkeys.left.name, group: panelHotkeys.left.group },
  });
  useHotkey(panelHotkeys.right.hotkey, tabs.toggle, {
    enabled: main !== undefined,
    ignoreInputs: true,
    requireReset: true,
    preventDefault: true,
    stopPropagation: true,
    meta: { name: panelHotkeys.right.name, group: panelHotkeys.right.group },
  });

  return (
    <OpenTabProvider value={tabs.openTabAndFocus}>
      <Box
        sx={{ position: "relative", display: "flex", flexGrow: 1, minWidth: 0, overflow: "hidden" }}
      >
        <Header
          leftToggle={
            shownLeft && (
              <PanelToggleButton
                side="left"
                open={leftOpen}
                shortcut={panelHotkeys.left.hotkey}
                onToggle={toggleLeft}
                tooltipPlacement="bottom"
              />
            )
          }
          rightToggle={
            main && (
              <PanelToggleButton
                side="right"
                open={tabs.visible}
                shortcut={panelHotkeys.right.hotkey}
                onToggle={tabs.toggle}
                tooltipPlacement="bottom"
              />
            )
          }
        />
        <SidePanel side="left" panel={shownLeft} open={leftOpen} animate={transitionEnabled} />
        <Box sx={{ display: "flex", flexDirection: "column", flexGrow: 1, minWidth: 0 }}>
          <PageTitleRow
            label={title}
            title={subtitle}
            heading={heading}
            actions={
              (actions || main) && (
                <>
                  {actions}
                  {actions && main && <Divider orientation="vertical" sx={{ height: 32, mx: 1 }} />}
                  {main && (
                    <PanelButton
                      ref={mainButton}
                      title={main.title}
                      icon={main.icon}
                      open={mainShown}
                      onToggle={() => (mainShown ? tabs.hide() : tabs.openTab(main.id))}
                    />
                  )}
                </>
              )
            }
            clearLeftToggle={shownLeft !== undefined && !leftOpen}
            clearRightToggle={main !== undefined && !tabs.visible}
            animate={transitionEnabled}
          />
          {banner}
          <Box
            component="main"
            sx={{
              flexGrow: 1,
              minHeight: 0,
              overflow: "auto",
              p: 1,
              bgcolor: surface === "plain" ? "background.default" : "background.subtle",
            }}
          >
            <ShownTabProvider value={tabs.shownId}>{children}</ShownTabProvider>
          </Box>
        </Box>
        <TabMemoryProvider scope={scope}>
          <KeepTabProvider value={tabs.keepTab}>
            <TabbedPanel
              main={main}
              scope={scope}
              shown={tabs.shown}
              active={tabs.active}
              open={tabs.visible}
              animate={transitionEnabled}
              previews={tabs.previews}
              onSelect={tabs.selectTab}
              onKeep={tabs.keepTab}
              onClose={tabs.closeTab}
              onNewTab={tabs.openLauncher}
              movable={tabs.movable}
              onMove={tabs.moveTab}
            />
          </KeepTabProvider>
        </TabMemoryProvider>
      </Box>
    </OpenTabProvider>
  );
}
