"use client";

import Box from "@mui/material/Box";
import Divider from "@mui/material/Divider";
import { useHotkey } from "@tanstack/react-hotkeys";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { Header } from "./frame/Header";
import { useShownLeftPanel } from "./navigation";
import { PageTitleRow } from "./frame/PageTitleRow";
import { PanelButton } from "./panels/PanelButton";
import { PanelToggleButton } from "./panels/PanelToggleButton";
import { SidePanel } from "./panels/SidePanel";
import { useTransitionEnabled } from "./useTransitionEnabled";
import { usePanelState } from "./panels/panelState";
import type { WorkspacePanel } from "./types";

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
  right?: WorkspacePanel;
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
  surface = "tinted",
  children,
}: WorkspacePageProps) {
  const leftOpen = usePanelState((state) => state.leftOpen);
  const shownLeftId = useShownLeftPanel();
  const rightOpen = usePanelState((state) => state.rightOpen);
  const toggle = usePanelState((state) => state.toggle);
  const toggleLeft = () => toggle("left");
  const toggleRight = () => toggle("right");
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
  useHotkey({ key: "B", ctrl: true, alt: true }, toggleRight, {
    enabled: right !== undefined,
    ignoreInputs: true,
    requireReset: true,
    preventDefault: true,
    stopPropagation: true,
  });

  return (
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
      />
      <SidePanel side="left" panel={shownLeft} open={leftOpen} animate={transitionEnabled} />
      <Box sx={{ display: "flex", flexDirection: "column", flexGrow: 1, minWidth: 0 }}>
        <PageTitleRow
          label={title}
          title={subtitle}
          heading={heading}
          actions={
            (actions || right) && (
              <>
                {actions}
                {actions && right && <Divider orientation="vertical" sx={{ height: 32, mx: 1 }} />}
                {right && (
                  <PanelButton
                    title={right.title}
                    icon={right.icon}
                    open={rightOpen}
                    onToggle={toggleRight}
                  />
                )}
              </>
            )
          }
          clearLeftToggle={shownLeft !== undefined && !leftOpen}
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
      <SidePanel
        side="right"
        panel={right}
        open={rightOpen}
        animate={transitionEnabled}
        onClose={toggleRight}
      />
    </Box>
  );
}
