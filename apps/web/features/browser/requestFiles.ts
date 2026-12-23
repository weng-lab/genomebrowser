import { parseUrl } from "./urlTracks";
import { trackFileNameSchema, type TrackFileName, type TrackFiles } from "./urlTrackTypes";

/** A track's files as a request names them: its main file, if it has one, and the others by name. */
export type RequestFiles = { url?: string; files?: TrackFiles };

// File names by their lowercase spelling, as names are matched without case.
const fileNames = new Map(trackFileNameSchema.options.map((name) => [name.toLowerCase(), name]));

/** The file a name names, matched without case. */
export function trackFileName(name: string): TrackFileName | undefined {
  return fileNames.get(name.toLowerCase());
}

// A file list's items are separated by a line break or tab, or by a space or comma before a name
// or a URL, so a space or comma inside a URL stays.
const separator = new RegExp(
  String.raw`\s*[\r\n\t]\s*|\s+(?=[a-z][a-z0-9]*=|https?://)|\s*,\s*(?=(?:${trackFileNameSchema.options.join("|")})=|https?://)`,
  "i",
);
const namedItem = /^([A-Za-z][A-Za-z0-9]*)=(.*)$/;

/**
 * Reads a list of a track's files, as a table's `URL` cell holds them: a bare URL names the main
 * file, and `name=URL` another, such as `index=URL` for a BAM file's index or `cpgPlus=URL` for a
 * methylC file. Items are separated by spaces, line breaks, or commas, and names are matched
 * without case. Returns the files, or why the list can't be read: an unknown name, a name or main
 * file given twice, or a URL that isn't absolute HTTP or HTTPS. Whether the track's type reads
 * the files named is checked with the track.
 */
export function readFileList(text: string): RequestFiles | string {
  const read: RequestFiles = {};
  const files: TrackFiles = {};
  for (const item of text.split(separator)) {
    if (item === "") continue;
    const named = /^https?:\/\//i.test(item) ? null : namedItem.exec(item);
    if (named) {
      const [, given, url] = named;
      const name = trackFileName(given);
      if (!name)
        return `"${given}" isn't a file name. Name a file with one of ${trackFileNameSchema.options.join(", ")}, as in index=URL, or give the main file's URL alone.`;
      if (files[name] !== undefined) return `${name} is given twice. Give each file once.`;
      if (!parseUrl(url)) return `${name} "${url}" is not an absolute HTTP or HTTPS URL.`;
      files[name] = url;
      continue;
    }
    if (!parseUrl(item)) return `"${item}" is not an absolute HTTP or HTTPS URL.`;
    if (read.url !== undefined)
      return "Two URLs have no name. Give the main file's URL alone, and name the others, as in index=URL.";
    read.url = item;
  }
  if (Object.keys(files).length > 0) read.files = files;
  return read;
}

/**
 * A track's files as `readFileList` reads them back, one per line: the main file first, then the
 * others in the order of their names.
 */
export function fileListText({ url, files = {} }: RequestFiles): string {
  const named = trackFileNameSchema.options.flatMap((name) => {
    const file = files[name];
    return file === undefined ? [] : [`${name}=${file}`];
  });
  return [...(url === undefined ? [] : [url]), ...named].join("\n");
}
