import { libraryCollections } from "./library";
import { collectionIdSchema } from "./schema";
import type { CollectionsView } from "./views";

// The Collections page's URLs, which follow its breadcrumbs:
//   /collections                                the user's collections
//   /collections/<id>                           one of them
//   /collections/trash                          Recently deleted
//   /collections/library                        the Library
//   /collections/library/<group>                a Library group
//   /collections/library/<group>/<collection>   a Library collection

/** The Collections page's title, which links to it from elsewhere say. */
export const collectionsPageName = "Tracks and collections";

// UCSC's former collections are spread across topics. Its bookmark opens the group
// that holds Repeat Annotations and Problematic Regions.
const legacyLibraryGroups = new Map([
  ["encode", "screen"],
  ["gencode", "gene-annotations"],
  ["ucsc", "repeats-genome-quality"],
]);

const base = "/collections";
const path = (...segments: string[]) =>
  [base, ...segments.map((segment) => encodeURIComponent(segment))].join("/");

/** The Collections page's path for a view. */
export function viewPath(view: CollectionsView): string {
  switch (view.kind) {
    case "mine":
      return base;
    case "collection":
      return path(view.id);
    case "trash":
      return path("trash");
    case "library":
      return path("library");
    case "libraryGroup":
      return path("library", view.id);
    case "libraryCollection": {
      const group = libraryCollections().find(({ id }) => id === view.id)?.group.id;
      return group ? path("library", group, view.id) : path("library");
    }
  }
}

/**
 * The view a Collections page path names. A Library collection is found by its own ID whatever
 * group the path names, since groups can be reorganized and its ID can't; `viewPath` gives its
 * path now. A path that names nothing shows the user's collections.
 */
export function pathView(pathname: string): CollectionsView {
  let segments: string[];
  try {
    segments = pathname.split("/").filter(Boolean).slice(1).map(decodeURIComponent);
  } catch {
    return { kind: "mine" };
  }
  const [first, second, third] = segments;
  if (first === undefined) return { kind: "mine" };
  if (first === "trash" && segments.length === 1) return { kind: "trash" };
  if (first !== "library") {
    return segments.length === 1 && collectionIdSchema.safeParse(first).success
      ? { kind: "collection", id: first }
      : { kind: "mine" };
  }
  const library = libraryCollections();
  if (third !== undefined && segments.length === 3 && library.some(({ id }) => id === third))
    return { kind: "libraryCollection", id: third };
  if (second !== undefined && segments.length === 2) {
    const id = legacyLibraryGroups.get(second) ?? second;
    if (library.some(({ group }) => group.id === id)) return { kind: "libraryGroup", id };
  }
  return { kind: "library" };
}
