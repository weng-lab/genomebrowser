import { trackUrls } from "../browser/trackUrls";

/**
 * The file a track shows, as its type and data URL, or undefined for a track without one, such
 * as the ruler. A session that shows a track's file already has that track. A type that reads
 * several files, such as methylC's channels, names each with where its settings keep it, so the
 * same files in other channels don't match. See `trackUrls` for which URLs count.
 */
export function trackFile({ type, config }: { type: string; config: unknown }) {
  if (type === "repeatmasker") {
    const sources = (config as { sources?: { standard?: unknown; joined?: unknown } } | undefined)
      ?.sources;
    if (typeof sources?.standard === "string" && typeof sources.joined === "string")
      return `${type} sources.standard=${sources.standard} sources.joined=${sources.joined}`;
  }
  const urls = Object.entries(trackUrls(config));
  if (urls.length === 0) return undefined;
  const [[path, url]] = urls;
  if (urls.length === 1 && path === "url") return `${type} ${url}`;
  return `${type} ${urls
    .map(([at, each]) => `${at}=${each}`)
    .toSorted()
    .join(" ")}`;
}
