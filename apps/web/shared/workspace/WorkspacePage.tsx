"use client";

import Box from "@mui/material/Box";
import Divider from "@mui/material/Divider";
import { useHotkey } from "@tanstack/react-hotkeys";
import { usePathname } from "next/navigation";
import { type ReactNode, useRef } from "react";
import { Header } from "./frame/Header";
import { useShownLeftPanel } from "./navigation";
import { PageTitleRow } from "./frame/PageTitleRow";
import { PanelButton } from "./panels/PanelButton";
import { PanelToggleButton } from "./panels/PanelToggleButton";
import { OpenTabProvider, useRightTabs } from "./panels/rightTabs";
import { SidePanel } from "./panels/SidePanel";
import { TabbedPanel } from "./panels/TabbedPanel";
import { TabMemoryProvider } from "./panels/tabMemory";
import { useTransitionEnabled } from "./useTransitionEnabled";
import { usePanelState } from "./panels/panelState";
import type { WorkspacePanel, WorkspaceTab } from "./types";

export type WorkspacePageProps = {
  title: string;
  subtitle?: ReactNode;
  /** Replaces the center title row's breadcrumbs, at its left end. It renders the page's own `h1`. */
  heading?: ReactNode;
  /** Shown at the title row's right end, before the right panel's button. */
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
   * What the right panel's tabs belong to, such as the open session. When it changes, every
   * tab but the main one closes, and what tabs kept with `useTabMemory` is forgotten, since
   * both were for the old one.
   */
  rightScope?: string;
  /**
   * The main area's background: the tinted workspace surface that cards sit on, by default, or
   * the plain page background for content drawn without cards, such as a table.
   */
  surface?: "tinted" | "plain";
  children: ReactNode;
};
export function WorkspacePage({
  title,
  subtitle,
  heading,
  actions,
  left,
  right,
  rightScope,
  surface = "tinted",
  children,
}: WorkspacePageProps) {
  const leftOpen = usePanelState((state) => state.leftOpen);
  const shownLeftId = useShownLeftPanel();
  const toggle = usePanelState((state) => state.toggle);
  const toggleLeft = () => toggle("left");
  // Hiding the right panel from inside it moves focus to the main tab's button.
  const mainButton = useRef<HTMLButtonElement>(null);
  const tabs = useRightTabs(right ?? [], {
    scope: rightScope,
    returnFocus: () => mainButton.current?.focus(),
  });
  const { main } = tabs;
  const mainShown = tabs.visible && tabs.active === main;
  const transitionEnabled = useTransitionEnabled(usePathname());
  const leftPanels = left === undefined ? [] : "children" in left ? [left] : left;
  const shownLeft: WorkspacePanel | undefined =
    leftPanels.find(({ id }) => id === shownLeftId) ?? leftPanels[0];
  useHotkey({ key: "B", ctrl: true }, toggleLeft, {
    enabled: shownLeft !== undefined,
    ignoreInputs: true,
    requireReset: true,
    preventDefault: true,
    stopPropagation: true,
  });
  useHotkey({ key: "B", ctrl: true, alt: true }, tabs.toggle, {
    enabled: main !== undefined,
    ignoreInputs: true,
    requireReset: true,
    preventDefault: true,
    stopPropagation: true,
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
            {children}
          </Box>
        </Box>
        <TabMemoryProvider scope={rightScope}>
          <TabbedPanel
            main={main}
            shown={tabs.shown}
            active={tabs.active}
            open={tabs.visible}
            animate={transitionEnabled}
            onSelect={tabs.selectTab}
            onClose={tabs.closeTab}
            onNewTab={tabs.openLauncher}
            movable={tabs.movable}
            onMove={tabs.moveTab}
          />
        </TabMemoryProvider>
      </Box>
    </OpenTabProvider>
  );
}
