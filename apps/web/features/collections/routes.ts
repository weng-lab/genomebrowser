import { libraryCollections } from "./library";
import { collectionIdSchema } from "./schema";
import type { CollectionsView } from "./views";

// The Collections page's URLs, which follow its breadcrumbs:
//   /collections                                the user's collections
//   /collections/<id>                           one of them
//   /collections/library                        the Library
//   /collections/library/<group>                a Library group
//   /collections/library/<collection>           a top-level Library collection
//   /collections/library/<group>/<collection>   a grouped Library collection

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
    case "library":
      return path("library");
    case "libraryGroup":
      return path("library", view.id);
    case "libraryCollection": {
      const collection = libraryCollections().find(({ id }) => id === view.id);
      if (!collection) return path("library");
      return collection.group
        ? path("library", collection.group.id, view.id)
        : path("library", view.id);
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
  if (first !== "library") {
    return segments.length === 1 && collectionIdSchema.safeParse(first).success
      ? { kind: "collection", id: first }
      : { kind: "mine" };
  }
  const library = libraryCollections();
  if (third !== undefined && segments.length === 3 && library.some(({ id }) => id === third))
    return { kind: "libraryCollection", id: third };
  if (second !== undefined && segments.length === 2) {
    if (second === "gencode") return { kind: "libraryGroup", id: "gene-annotations" };
    if (library.some(({ group }) => group?.id === second))
      return { kind: "libraryGroup", id: second };
    if (library.some(({ id }) => id === second)) return { kind: "libraryCollection", id: second };
  }
  return { kind: "library" };
}
