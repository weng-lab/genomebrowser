import { createContext, type ReactNode } from "react";

/** What the workspace shows with every page's title row, whatever the page. */
export type WorkspaceTitle = {
  /** Replaces each page's breadcrumbs at the row's left end. It renders the page's `h1`. */
  heading?: ReactNode;
  /** Shown at the row's right end, before the page's own actions. */
  actions?: ReactNode;
  /** Shown below the title row, above the scrolling page content. */
  banner?: ReactNode;
};

/** The workspace's part of every title row, for `WorkspacePage`. */
export const WorkspaceTitleContext = createContext<WorkspaceTitle>({});
