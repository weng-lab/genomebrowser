import { readFileSync } from "node:fs";
import { URL as NodeURL } from "node:url";
import { vi } from "vitest";

export function readerFixture(path: string) {
  return new Uint8Array(
    readFileSync(new NodeURL(`../../../reader/test/fixtures/${path}`, import.meta.url)),
  );
}

/** A little-endian 2bit file holding one sequence, chr1, of 12 bases. */
export function twoBitFixture() {
  const bytes = new Uint8Array(60);
  const view = new DataView(bytes.buffer);
  const uint = (at: number, value: number) => view.setUint32(at, value, true);
  uint(0, 0x1a412743);
  uint(8, 1);
  bytes[16] = 4;
  bytes.set(new TextEncoder().encode("chr1"), 17);
  uint(21, 25);
  uint(25, 12);
  uint(53, 0);
  bytes.set([0x1b, 0x1b, 0x1b], 57);
  return bytes;
}

export function requestUrl(input: RequestInfo | URL) {
  return typeof input === "string" ? input : "url" in input ? input.url : input.href;
}

/** Serve indexed fixtures over HTTP ranges. A status simulates a host error or ignored range. */
export function serveRanges(
  resolve: (url: string) => Uint8Array | number | undefined,
  { allowWholeFiles = false } = {},
) {
  const request = vi.fn<typeof fetch>(async (input, init) => {
    init?.signal?.throwIfAborted();
    const file = resolve(requestUrl(input));
    if (file === undefined) throw new TypeError("Failed to fetch");
    if (typeof file === "number") return new Response(null, { status: file });
    const header = new Headers(init?.headers).get("Range");
    if (allowWholeFiles && !header) return new Response(new Uint8Array(file));
    const range = /^bytes=(\d+)-(\d+)$/.exec(header ?? "");
    if (!range) throw new Error("Expected an explicit byte range");
    const start = Number(range[1]);
    if (start >= file.length) return new Response(null, { status: 416 });
    const end = Math.min(Number(range[2]), file.length - 1);
    return new Response(new Uint8Array(file.subarray(start, end + 1)), {
      status: 206,
      headers: { "Content-Range": `bytes ${start}-${end}/${file.length}` },
    });
  });
  vi.stubGlobal("fetch", request);
  return request;
}

export function serveNamedBigBeds(files: Record<string, Uint8Array>) {
  return serveRanges((url) => {
    const name = /([^/]+)\.bb(?:\?.*)?$/.exec(url)?.[1];
    return (name && files[name]) || 404;
  });
}
