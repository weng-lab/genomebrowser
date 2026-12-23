/**
 * The files a track shows, by where its settings keep each URL: its `url` setting, or for a type
 * without one that reads several files, every `url` setting at any depth, such as
 * `urls.plusStrand.cpg.url` for methylC. A BigWig that layers other signals over its own lists
 * theirs too, as `signal.overlays.0.url`. Tracks of one type with the same URLs show the same
 * files. Other URLs, such as a BAM index or a source link, aren't listed. Empty for a track
 * without files, such as the ruler.
 */
export function trackUrls(config: unknown): Record<string, string> {
  const url = (config as { url?: unknown } | undefined)?.url;
  if (typeof url === "string" && !layersSignals(config)) return url === "" ? {} : { url };
  const urls: Record<string, string> = {};
  collect(config, "", urls);
  return urls;
}

/** Whether a track is a BigWig that layers other files' signals over its own. */
export function layersSignals(config: unknown): boolean {
  const overlays = (config as { signal?: { overlays?: unknown } } | undefined)?.signal?.overlays;
  return Array.isArray(overlays) && overlays.length > 0;
}

function collect(value: unknown, path: string, urls: Record<string, string>) {
  if (typeof value !== "object" || value === null) return;
  for (const [key, field] of Object.entries(value)) {
    const at = path ? `${path}.${key}` : key;
    if (key !== "url") collect(field, at, urls);
    else if (typeof field === "string" && field !== "") urls[at] = field;
  }
}
