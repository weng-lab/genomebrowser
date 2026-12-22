/**
 * The file a track shows, as its type and data URL, or undefined for a track without one, such
 * as the ruler. A session that shows a track's file already has that track. A type that reads
 * several files, such as methylC's channels, names each with where its settings keep it, so the
 * same files in other channels don't match.
 */
export function trackFile({ type, config }: { type: string; config: unknown }) {
  const fields = config as { url?: unknown; signal?: { overlays?: unknown } } | undefined;
  const overlays = type === "bigwig" ? fields?.signal?.overlays : undefined;
  if (typeof fields?.url === "string" && !(Array.isArray(overlays) && overlays.length > 0))
    return `${type} ${fields.url}`;
  if (type === "repeatmasker") {
    const sources = (config as { sources?: { standard?: unknown; joined?: unknown } } | undefined)
      ?.sources;
    if (typeof sources?.standard === "string" && typeof sources.joined === "string")
      return `${type} sources.standard=${sources.standard} sources.joined=${sources.joined}`;
  }
  const urls: string[] = [];
  collectUrls(config, "", urls);
  return urls.length > 0 ? `${type} ${urls.toSorted().join(" ")}` : undefined;
}

/** Adds each `url` setting under `value` that names a file to `urls`, as `path=url`. */
function collectUrls(value: unknown, path: string, urls: string[]) {
  if (typeof value !== "object" || value === null) return;
  for (const [key, field] of Object.entries(value)) {
    const at = path ? `${path}.${key}` : key;
    if (key !== "url") collectUrls(field, at, urls);
    else if (typeof field === "string" && field !== "") urls.push(`${at}=${field}`);
  }
}
