import type { ReactNode } from "react";
import { SessionCollectionsPage } from "./SessionCollectionsPage";

/** Shared by every Collections URL, which names the collection the page shows. */
export default function CollectionsLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <SessionCollectionsPage />
      {children}
    </>
  );
}
