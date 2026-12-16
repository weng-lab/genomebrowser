import { redirect } from "next/navigation";
import { pathView, viewPath } from "../../../../features/collections/routes";

/**
 * Every Collections URL (see `features/collections/routes.ts`). The layout shows the page, so it
 * persists, with its tree's open groups, while the URL names one collection after another. A path
 * that isn't its view's own, such as a Library collection's under its old group, or one that
 * names nothing, redirects to the view's.
 */
export default async function CollectionsPath({
  params,
}: {
  params: Promise<{ path?: string[] }>;
}) {
  const { path = [] } = await params;
  const pathname = ["/collections", ...path.map((segment) => encodeURIComponent(segment))].join(
    "/",
  );
  const own = viewPath(pathView(pathname));
  if (own !== pathname) {
    redirect(own);
  }
  return null;
}
