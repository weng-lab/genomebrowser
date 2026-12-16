const entities: Record<string, string> = {
  "#39": "'",
  amp: "&",
  apos: "'",
  gt: ">",
  lt: "<",
  nbsp: " ",
  quot: '"',
};

/** UCSC includes formatting tags and entities. Render their text as React content. */
export function sourceText(value: string, format: "inline" | "multiline" = "inline") {
  // Inline fields include link targets. Keep their limited entity set and strip breaks.
  const text = format === "multiline" ? value.replaceAll(/<br\s*\/?\s*>/gi, "\n") : value;
  return text
    .replaceAll(/<[^>]*>/g, "")
    .replaceAll(/&(#x[\da-f]+|#\d+|\w+);/gi, (entity: string, name: string) => {
      if (Object.hasOwn(entities, name)) {
        return entities[name];
      }
      if (format === "inline" || !name.startsWith("#")) {
        return entity;
      }
      const digitStart = name[1]?.toLowerCase() === "x" ? 2 : 1;
      const code = Number.parseInt(name.slice(digitStart), digitStart === 2 ? 16 : 10);
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : entity;
    })
    .trim();
}
