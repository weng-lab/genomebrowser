"use client";

import { useState } from "react";
import { WorkspacePage } from "../../../shared/workspace/WorkspacePage";
import { CollectionsScope, useCollections } from "../CollectionsProvider";
import type { CollectionsState } from "../collectionsStore";
import type { Collection } from "../schema";
import type { OpenSession } from "../sessionTracks";
import type { CollectionsView } from "../views";
import { CollectionContent } from "./CollectionContent";
import { CollectionsNotice } from "./CollectionsNotice";
import { CollectionTree } from "./CollectionTree";

type CollectionsPageProps = {
  /** The assembly whose collections and Library the page shows, such as the open session's. */
  assembly: string;
  /**
   * The open session, which the page adds tracks to and marks the tracks it has, or undefined
   * while none is open. The app passes it in, as collections don't depend on sessions.
   */
  session: OpenSession | undefined;
};

/**
 * Tracks and collections: the user's collections and the Library's, in a tree, with the chosen
 * one beside it. Tracks chosen there can be added to the open session.
 */
export function CollectionsPage({ assembly, session }: CollectionsPageProps) {
  return (
    <CollectionsScope assembly={assembly}>
      <CollectionsLayout session={session} />
      <CollectionsNotice />
    </CollectionsScope>
  );
}

function CollectionsLayout({ session }: { session: OpenSession | undefined }) {
  const [chosen, setView] = useState<CollectionsView>({ kind: "mine" });
  const status = useCollections((state) => state.status);
  const collections = useCollections((state) => state.collections);
  const view = shownView(chosen, status, collections);
  return (
    <WorkspacePage
      title="Tracks and collections"
      left={{ title: "Browse", children: <CollectionTree view={view} onSelect={setView} /> }}
      surface="plain"
    >
      {/* Each view starts with nothing selected, searched, sorted, or filtered. */}
      <CollectionContent
        key={"id" in view ? `${view.kind}:${view.id}` : view.kind}
        view={view}
        onSelect={setView}
        session={session}
      />
    </WorkspacePage>
  );
}

/**
 * The view to show for the one chosen. Signed out, the user has only the Library. A collection
 * deleted elsewhere, or here, shows the user's collections; Undo brings it back.
 */
function shownView(
  chosen: CollectionsView,
  status: CollectionsState["status"],
  collections: readonly Collection[],
): CollectionsView {
  if (status === "signed-out" && !chosen.kind.startsWith("library")) return { kind: "library" };
  const gone =
    chosen.kind === "collection" &&
    status === "ready" &&
    !collections.some(({ id }) => id === chosen.id);
  return gone ? { kind: "mine" } : chosen;
}
