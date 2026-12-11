import type { ReactNode } from "react";

export type Side = "left" | "right";
export type WorkspaceNavigationItem = {
  href: string;
  /** Names the entry, so it must be unique within the side bar. */
  label: string;
  icon: ReactNode;
  /**
   * The id of a left panel that the page at `href` supplies. On that page, the entry shows the
   * panel, or hides it while it is shown; elsewhere it goes there with the panel shown. Until an
   * entry chooses one, the page shows the panel of its first entry.
   */
  panel?: string;
};
/** The side bar's links: groups from the top, separated by lines, then links at the bottom. */
export type WorkspaceNavigation = {
  sections: readonly (readonly WorkspaceNavigationItem[])[];
  bottom?: readonly WorkspaceNavigationItem[];
};
export type WorkspacePanel = {
  /** Which of a page's left panels this is, for navigation entries that show it. */
  id?: string;
  title: string;
  /** Shown beside the title in the panel's title row, or on its tab and title-row button. */
  icon?: ReactNode;
  children: ReactNode;
};
/**
 * A tab the page can show in the right panel. Its content mounts when the tab opens and
 * unmounts when it closes, except the page's main tab, which stays mounted while closed.
 */
export type WorkspaceTab = WorkspacePanel & {
  /** Names what the tab shows, so opening it again shows the open tab instead of a second one. */
  id: string;
  /** Required: a tab that is not shown is only its icon, with the title in a tooltip. */
  icon: ReactNode;
};
