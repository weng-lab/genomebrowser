"use client";

import { WorkspacePage } from "../../../shared/workspace/WorkspacePage";
import { CollectionsScope, useCollections } from "../CollectionsProvider";
import type { CollectionsState } from "../collectionsStore";
import { libraryCollections } from "../library";
import { collectionsPageName } from "../routes";
import type { Collection } from "../schema";
import type { OpenSession } from "../sessionTracks";
import type { CollectionsView } from "../views";
import { CollectionContent } from "./CollectionContent";
import { CollectionsNotice } from "./CollectionsNotice";
import { CollectionTree } from "./CollectionTree";
import { TrashContent } from "./TrashContent";

type CollectionsPageProps = {
  /** The assembly whose collections and Library the page shows, such as the open session's. */
  assembly: string;
  onAssembly: (assembly: string) => void;
  /**
   * The open session, which the page adds tracks to and marks the tracks it has, or undefined
   * while none is open. The app passes it in, as collections don't depend on sessions.
   */
  session: OpenSession | undefined;
  /** What the page shows, as its URL names it (see `routes.ts`). */
  view: CollectionsView;
  /** Show another view, by going to its URL. */
  onSelect: (view: CollectionsView) => void;
  /** What the view starts searched for, as its URL says. */
  initialSearch?: string;
};

/**
 * Tracks and collections: the user's collections and the Library's, in a tree, with the chosen
 * one beside it. Tracks chosen there can be added to the open session.
 */
export function CollectionsPage({
  assembly,
  onAssembly,
  session,
  view,
  onSelect,
  initialSearch,
}: CollectionsPageProps) {
  return (
    <CollectionsScope assembly={assembly}>
      <CollectionsLayout
        key={assembly}
        chosen={view}
        onAssembly={onAssembly}
        onSelect={onSelect}
        session={session}
        initialSearch={initialSearch}
      />
      <CollectionsNotice />
    </CollectionsScope>
  );
}

function CollectionsLayout({
  chosen,
  onAssembly,
  onSelect,
  session,
  initialSearch,
}: {
  chosen: CollectionsView;
  onAssembly: (assembly: string) => void;
  onSelect: (view: CollectionsView) => void;
  session: OpenSession | undefined;
  initialSearch: string | undefined;
}) {
  const assembly = useCollections((state) => state.assembly);
  const status = useCollections((state) => state.status);
  const collections = useCollections((state) => state.collections);
  const view = shownView(chosen, assembly, status, collections);
  return (
    <WorkspacePage
      title={collectionsPageName}
      left={{
        title: "Browse",
        children: <CollectionTree view={view} onSelect={onSelect} onAssembly={onAssembly} />,
      }}
      surface="plain"
    >
      {view.kind === "trash" ? (
        <TrashContent onSelect={onSelect} />
      ) : (
        // Each view starts with nothing selected, sorted, or filtered, searched as its URL says.
        <CollectionContent
          key={"id" in view ? `${view.kind}:${view.id}` : view.kind}
          view={view}
          onSelect={onSelect}
          session={session}
          initialSearch={initialSearch}
        />
      )}
    </WorkspacePage>
  );
}

/**
 * The view to show for the one chosen. Signed out, the user has only the Library. A collection
 * deleted elsewhere, or here, shows the user's collections; Undo brings it back. A Library
 * collection or group outside the assembly being browsed shows the Library.
 */
function shownView(
  chosen: CollectionsView,
  assembly: string,
  status: CollectionsState["status"],
  collections: readonly Collection[],
): CollectionsView {
  if (status === "signed-out" && !chosen.kind.startsWith("library")) return { kind: "library" };
  const library = libraryCollections(assembly);
  if (chosen.kind === "libraryCollection" && !library.some(({ id }) => id === chosen.id))
    return { kind: "library" };
  if (chosen.kind === "libraryGroup" && !library.some(({ group }) => group.id === chosen.id))
    return { kind: "library" };
  const gone =
    chosen.kind === "collection" &&
    status === "ready" &&
    !collections.some(({ id }) => id === chosen.id);
  return gone ? { kind: "mine" } : chosen;
}
