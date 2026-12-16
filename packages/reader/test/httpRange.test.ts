import { afterEach, describe, expect, it, vi } from "vitest";
import { HttpStatusError } from "../src/httpStatusError";
import { readBoundedRange, readExactRange } from "../src/internal/httpRange";

const url = "https://example.test/file.bb";

function partialResponse(body: number[], contentRange: string | null): Response {
  const headers = new Headers();
  if (contentRange !== null) {
    headers.set("Content-Range", contentRange);
  }
  return new Response(Uint8Array.from(body), { status: 206, headers });
}

// An unread range response can keep downloading the entire file after the read rejects.
function serveStream(init: ResponseInit) {
  const cancel = vi.fn<() => Promise<void>>();
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(Uint8Array.of(1, 2));
      controller.close();
    },
    cancel,
  });
  vi.stubGlobal("fetch", vi.fn<typeof fetch>().mockResolvedValue(new Response(body, init)));
  return cancel;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe.each([
  { name: "exact", read: (signal?: AbortSignal) => readExactRange(url, 10n, 2n, { signal }) },
  {
    name: "bounded",
    read: (signal?: AbortSignal) => readBoundedRange(url, 10n, 2n, 4n, { signal }),
  },
])("$name range response", ({ read }) => {
  it("cancels a full download and preserves the HTTP error even if cancellation fails", async () => {
    const cancel = serveStream({ status: 200 });
    cancel.mockRejectedValue(new Error("cancellation failed"));

    const error = await read().catch((error_: unknown) => error_);
    expect(error).toBeInstanceOf(HttpStatusError);
    expect(error).toMatchObject({ status: 200 });
    expect(cancel).toHaveBeenCalledOnce();
  });

  it("cancels the unread body and preserves the reason for an abort after fetch resolves", async () => {
    const cancel = serveStream({ status: 206 });
    const controller = new AbortController();
    const reason = new DOMException("cancelled", "AbortError");

    const pending = read(controller.signal);
    controller.abort(reason);

    await expect(pending).rejects.toBe(reason);
    expect(cancel).toHaveBeenCalledOnce();
  });

  it.each([
    ["Content-Encoding", { "Content-Encoding": "gzip" }],
    ["invalid Content-Range", { "Content-Range": "bytes invalid" }],
    ["inconsistent complete length", { "Content-Range": "bytes 10-11/11" }],
  ])("cancels a response with %s", async (message, headers) => {
    const cancel = serveStream({ status: 206, headers });

    await expect(read()).rejects.toThrow(message);
    expect(cancel).toHaveBeenCalledOnce();
  });

  it.each(["bytes 11-12/20", "bytes 10-10/20", "bytes 10-14/20"])(
    "cancels a response outside the requested range (%s)",
    async (contentRange) => {
      const cancel = serveStream({ status: 206, headers: { "Content-Range": contentRange } });

      await expect(read()).rejects.toThrow("does not match the requested byte range");
      expect(cancel).toHaveBeenCalledOnce();
    },
  );

  it("reads a valid body without cancelling it", async () => {
    const cancel = serveStream({ status: 206, headers: { "Content-Range": "bytes 10-11/12" } });

    await expect(read()).resolves.toEqual(Uint8Array.of(1, 2));
    expect(cancel).not.toHaveBeenCalled();
  });
});

describe("readExactRange", () => {
  it("requests and verifies an exact inclusive range without narrowing its bigint offset", async () => {
    const offset = 9_007_199_254_740_993n;
    const signal = new AbortController().signal;
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(partialResponse([4, 5, 6], `bytes ${offset}-${offset + 2n}/*`));
    vi.stubGlobal("fetch", fetchMock);

    await expect(readExactRange(url, offset, 3n, { signal })).resolves.toEqual(
      Uint8Array.from([4, 5, 6]),
    );
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(fetchMock).toHaveBeenCalledWith(url, {
      headers: { Range: `bytes=${offset}-${offset + 2n}` },
      cache: "no-store",
      signal,
    });
  });

  it("accepts an exact 206 response when Content-Range is inaccessible", async () => {
    vi.stubGlobal("fetch", vi.fn<typeof fetch>().mockResolvedValue(partialResponse([1, 2], null)));

    await expect(readExactRange(url, 10n, 2n)).resolves.toEqual(Uint8Array.from([1, 2]));
  });

  it("retains only a validated numeric complete resource size", async () => {
    const metadata: { resourceSize?: bigint } = {};
    vi.stubGlobal(
      "fetch",
      vi
        .fn<typeof fetch>()
        .mockResolvedValueOnce(partialResponse([1, 2], "bytes 10-11/20"))
        .mockResolvedValueOnce(partialResponse([3, 4], "bytes 12-13/*"))
        .mockResolvedValueOnce(partialResponse([5], "bytes 14-15/20")),
    );

    await expect(readExactRange(url, 10n, 2n, { metadata })).resolves.toEqual(
      Uint8Array.from([1, 2]),
    );
    expect(metadata.resourceSize).toBe(20n);

    const wildcardMetadata: { resourceSize?: bigint } = {};
    await expect(readExactRange(url, 12n, 2n, { metadata: wildcardMetadata })).resolves.toEqual(
      Uint8Array.from([3, 4]),
    );
    expect(wildcardMetadata.resourceSize).toBeUndefined();

    const failedMetadata: { resourceSize?: bigint } = {};
    await expect(readExactRange(url, 14n, 2n, { metadata: failedMetadata })).rejects.toThrow(
      "expected exactly 2",
    );
    expect(failedMetadata.resourceSize).toBeUndefined();
  });

  it.each([
    ["a short body", () => partialResponse([1], "bytes 10-11/20")],
    ["an oversized body", () => partialResponse([1, 2, 3], "bytes 10-11/20")],
    ["a short body without Content-Range", () => partialResponse([1], null)],
    ["an oversized body without Content-Range", () => partialResponse([1, 2, 3], null)],
  ])("rejects %s with an ordinary error", async (_case, responseFactory) => {
    vi.stubGlobal("fetch", vi.fn<typeof fetch>().mockResolvedValue(responseFactory()));

    await expect(readExactRange(url, 10n, 2n)).rejects.toBeInstanceOf(Error);
  });

  it("preserves native fetch failures and rejects unsafe spans before fetching", async () => {
    const networkFailure = new TypeError("network unavailable");
    const fetchMock = vi.fn<typeof fetch>().mockRejectedValue(networkFailure);
    vi.stubGlobal("fetch", fetchMock);

    await expect(readExactRange(url, 0n, 1n)).rejects.toBe(networkFailure);
    await expect(readExactRange(url, 0n, 9_007_199_254_740_992n)).rejects.toBeInstanceOf(
      RangeError,
    );
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("preserves abort reasons and keeps concurrent request signals independent", async () => {
    const resolutions: ((response: Response) => void)[] = [];
    const fetchMock = vi.fn<typeof fetch>().mockImplementation((_input, init) => {
      return new Promise<Response>((resolve, reject) => {
        resolutions.push(resolve);
        init?.signal?.addEventListener("abort", () => reject(init.signal?.reason), { once: true });
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    const abortedController = new AbortController();
    const activeController = new AbortController();
    const abortedMetadata: { resourceSize?: bigint } = {};
    const activeMetadata: { resourceSize?: bigint } = {};
    const abortReason = new DOMException("cancelled", "AbortError");
    const abortedRead = readExactRange(url, 0n, 2n, {
      signal: abortedController.signal,
      metadata: abortedMetadata,
    });
    const activeRead = readExactRange(url, 2n, 2n, {
      signal: activeController.signal,
      metadata: activeMetadata,
    });
    const settled = Promise.allSettled([abortedRead, activeRead]);

    abortedController.abort(abortReason);
    resolutions[1]?.(partialResponse([3, 4], "bytes 2-3/4"));

    const [abortedResult, activeResult] = await settled;
    expect(abortedResult).toEqual({ status: "rejected", reason: abortReason });
    expect(activeResult).toEqual({ status: "fulfilled", value: Uint8Array.from([3, 4]) });
    expect(abortedMetadata.resourceSize).toBeUndefined();
    expect(activeMetadata.resourceSize).toBe(4n);
    expect(activeController.signal.aborted).toBe(false);
  });
});

describe("readBoundedRange", () => {
  it("accepts hidden Content-Range and visible EOF-short bodies within its bounds", async () => {
    const metadata: { resourceSize?: bigint } = {};
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(partialResponse([1, 2, 3], null))
      .mockResolvedValueOnce(partialResponse([4, 5], "bytes 20-21/22"));
    vi.stubGlobal("fetch", fetchMock);

    await expect(readBoundedRange(url, 10n, 2n, 4n)).resolves.toEqual(Uint8Array.from([1, 2, 3]));
    await expect(readBoundedRange(url, 20n, 2n, 4n, { metadata })).resolves.toEqual(
      Uint8Array.from([4, 5]),
    );
    expect(metadata.resourceSize).toBe(22n);
    expect(fetchMock.mock.calls.map(([, init]) => new Headers(init?.headers).get("Range"))).toEqual(
      ["bytes=10-13", "bytes=20-23"],
    );
  });

  it.each([
    ["a body shorter than the minimum", () => partialResponse([1], null)],
    ["a body longer than the maximum", () => partialResponse([1, 2, 3, 4, 5], null)],
    ["a visible range longer than its body", () => partialResponse([1, 2], "bytes 10-13/20")],
  ])("rejects %s", async (_case, responseFactory) => {
    vi.stubGlobal("fetch", vi.fn<typeof fetch>().mockResolvedValue(responseFactory()));

    await expect(readBoundedRange(url, 10n, 2n, 4n)).rejects.toBeInstanceOf(Error);
  });

  it("preserves abort reasons and rejects invalid bounds before fetching", async () => {
    const controller = new AbortController();
    const reason = new DOMException("cancelled", "AbortError");
    const fetchMock = vi.fn<typeof fetch>().mockImplementation((_input, init) => {
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(init.signal?.reason), {
          once: true,
        });
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    const read = readBoundedRange(url, 0n, 2n, 4n, { signal: controller.signal });
    controller.abort(reason);
    await expect(read).rejects.toBe(reason);
    await expect(readBoundedRange(url, 0n, 5n, 4n)).rejects.toBeInstanceOf(RangeError);
    await expect(readBoundedRange(url, 0n, 1n, 9_007_199_254_740_992n)).rejects.toBeInstanceOf(
      RangeError,
    );
    expect(fetchMock).toHaveBeenCalledOnce();
  });
});
