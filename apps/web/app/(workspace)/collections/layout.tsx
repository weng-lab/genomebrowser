import { Suspense, type ReactNode } from "react";
import { SessionCollectionsPage } from "./SessionCollectionsPage";

/** Shared by every Collections URL, which names the collection the page shows. */
export default function CollectionsLayout({ children }: { children: ReactNode }) {
  return (
    <>
      {/* It reads the URL's search, which prerendering can't know. The workspace shows a skeleton
          until the account loads, so nothing of the page is lost from the prerendered HTML. */}
      <Suspense>
        <SessionCollectionsPage />
      </Suspense>
      {children}
    </>
  );
}
