/**
 * The file URLs in a track's settings, by where its settings keep each: `url`, and any other
 * setting named like `indexUrl`, at any depth, such as `channels.cpgPlus.url` for a track that
 * reads several files. Empty for a track without files, such as the ruler.
 */
export function trackUrls(config: unknown): Record<string, string> {
  const urls: Record<string, string> = {};
  collect(config, "", urls);
  return urls;
}

function collect(value: unknown, path: string, urls: Record<string, string>) {
  if (typeof value !== "object" || value === null) return;
  for (const [key, field] of Object.entries(value)) {
    const at = path ? `${path}.${key}` : key;
    if (typeof field === "string") {
      if (field !== "" && (key === "url" || key.endsWith("Url"))) urls[at] = field;
    } else collect(field, at, urls);
  }
}
