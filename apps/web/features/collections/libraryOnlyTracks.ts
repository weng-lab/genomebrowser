import type { LibraryTrackMatch } from "../browser/urlTracks";
import { libraryCollections, readLibraryCollection } from "./library";
import { viewPath } from "./routes";

const libraryOnlyCollections = libraryCollections().filter(({ libraryOnly }) => libraryOnly);

/** Finds the curated entry for a restricted URL, preferring the current assembly. */
export async function findLibraryOnlyTrack(
  url: URL,
  assembly: string,
): Promise<LibraryTrackMatch | undefined> {
  const key = fileKey(url);
  let otherAssembly: LibraryTrackMatch | undefined;

  for (const collection of libraryOnlyCollections) {
    const { tracks } = await readLibraryCollection(collection.id);
    const track = tracks.find(({ entry }) => {
      const source = typeof entry.config.url === "string" ? URL.parse(entry.config.url) : null;
      return source !== null && fileKey(source) === key;
    });
    if (!track) continue;
    const match = {
      id: track.id,
      title: track.entry.base.title,
      assembly: collection.assembly,
      group: collection.group.name,
      collection: collection.name,
    };
    if (collection.assembly === assembly) {
      return {
        ...match,
        href: viewPath({ kind: "libraryCollection", id: collection.id }),
      };
    }
    otherAssembly ??= match;
  }

  return otherAssembly;
}

function fileKey(url: URL) {
  // UCSC's download hosts and browser mirrors expose the same files under /gbdb.
  const host =
    !url.port && url.hostname.endsWith(".ucsc.edu") && url.pathname.startsWith("/gbdb/")
      ? "ucsc.edu"
      : url.host;
  return host + url.pathname;
}
