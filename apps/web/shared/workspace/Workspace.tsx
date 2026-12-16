"use client";

import Box from "@mui/material/Box";
import CssBaseline from "@mui/material/CssBaseline";
import { ThemeProvider } from "@mui/material/styles";
import { useMemo } from "react";
import type { ReactNode } from "react";
import { SideBar } from "./frame/SideBar";
import { NavigationContext } from "./navigation";
import { PanelStateProvider } from "./panels/panelState";
import { theme } from "../ui/theme";
import { WorkspaceTitleContext } from "./title";
import type { WorkspaceTitle } from "./title";
import type { WorkspaceNavigation } from "./types";

export type WorkspaceProps = WorkspaceTitle & {
  navigation: WorkspaceNavigation;
  children: ReactNode;
  /** Shown at the top of the side bar, above the navigation, such as the app's logo. */
  brand?: ReactNode;
  footer?: ReactNode;
};

/**
 * The frame every page shares: the side bar, and with `heading` and `actions`, the same controls
 * in each page's title row, in the same place whatever the page.
 */
export function Workspace({
  navigation,
  children,
  brand,
  footer,
  heading,
  actions,
}: WorkspaceProps) {
  const title = useMemo(() => ({ heading, actions }), [heading, actions]);
  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <PanelStateProvider>
        <NavigationContext value={navigation}>
          <WorkspaceTitleContext value={title}>
            <Box
              sx={{ position: "relative", display: "flex", height: "100dvh", overflow: "hidden" }}
            >
              <SideBar navigation={navigation} brand={brand} footer={footer} />
              <Box sx={{ display: "flex", flexGrow: 1, minWidth: 0 }}>{children}</Box>
            </Box>
          </WorkspaceTitleContext>
        </NavigationContext>
      </PanelStateProvider>
    </ThemeProvider>
  );
}
