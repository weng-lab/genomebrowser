import { HttpStatusError } from "../httpStatusError";
import { unsignedBigIntToNumber } from "./bigint";

const MAX_UINT64 = 18_446_744_073_709_551_615n;
const CONTENT_RANGE_PATTERN = /^bytes (\d+)-(\d+)\/(\d+|\*)$/i;

function validateRange(offset: bigint, length: bigint): { end: bigint; byteLength: number } {
  if (offset < 0n || offset > MAX_UINT64) {
    throw new RangeError("Range offset must be an unsigned 64-bit value");
  }
  if (length <= 0n) {
    throw new RangeError("Range length must be positive");
  }

  const byteLength = unsignedBigIntToNumber(length, "Range length");
  const end = offset + length - 1n;
  if (end > MAX_UINT64) {
    throw new RangeError("Range end exceeds the unsigned 64-bit limit");
  }

  return { end, byteLength };
}

export type ExactRangeMetadata = {
  resourceSize?: bigint;
};

export type ExactRangeOptions = {
  signal?: AbortSignal;
  metadata?: ExactRangeMetadata;
};

type ParsedContentRange = {
  start: bigint;
  end: bigint;
  completeLength?: bigint;
};

function parseContentRange(contentRange: string | null): ParsedContentRange | undefined {
  // Browsers hide Content-Range unless the server exposes it through CORS. In that case,
  // readExactRange still requires a 206 response and an exact body length.
  if (contentRange === null) {
    return undefined;
  }

  const match = CONTENT_RANGE_PATTERN.exec(contentRange);
  if (match === null) {
    throw new Error("Partial response has an invalid Content-Range header");
  }

  const start = BigInt(match[1]);
  const end = BigInt(match[2]);
  const completeLength = match[3] === "*" ? undefined : BigInt(match[3]);

  if (completeLength !== undefined && completeLength <= end) {
    throw new Error("Partial response has an inconsistent complete length");
  }
  return { start, end, completeLength };
}

function validateContentRange(
  contentRange: ParsedContentRange | undefined,
  offset: bigint,
  minEnd: bigint,
  maxEnd = minEnd,
): void {
  if (contentRange === undefined) {
    return;
  }
  if (contentRange.start !== offset || contentRange.end < minEnd || contentRange.end > maxEnd) {
    throw new Error("Partial response does not match the requested byte range");
  }
}

function retainResourceSize(resourceSize: bigint | undefined, options?: ExactRangeOptions): void {
  if (resourceSize !== undefined && options?.metadata !== undefined) {
    options.metadata.resourceSize ??= resourceSize;
  }
}

async function fetchRange(
  url: string,
  { offset, end, minEnd = end }: { offset: bigint; end: bigint; minEnd?: bigint },
  signal?: AbortSignal,
): Promise<{ body: ArrayBuffer; contentRange: ParsedContentRange | undefined }> {
  signal?.throwIfAborted();
  const response = await fetch(url, {
    headers: { Range: `bytes=${offset}-${end}` },
    // Cached 206 responses can contain corrupt bytes even when status and length match.
    cache: "no-store",
    signal,
  });

  let contentRange: ParsedContentRange | undefined;
  try {
    signal?.throwIfAborted();
    if (response.status !== 206) {
      throw new HttpStatusError(
        `Expected a 206 Partial Content response, received ${response.status}`,
        response.status,
      );
    }
    if (response.headers.has("Content-Encoding")) {
      throw new Error("Partial response must not use Content-Encoding");
    }
    contentRange = parseContentRange(response.headers.get("Content-Range"));
    validateContentRange(contentRange, offset, minEnd, end);
    signal?.throwIfAborted();
  } catch (error) {
    try {
      await response.body?.cancel();
    } catch {
      // A failed cancellation must not replace the original response or abort error.
    }
    throw error;
  }

  return { body: await response.arrayBuffer(), contentRange };
}

export async function readExactRange(
  url: string,
  offset: bigint,
  length: bigint,
  options?: ExactRangeOptions,
): Promise<Uint8Array> {
  const signal = options?.signal;
  const { end, byteLength } = validateRange(offset, length);
  const { body, contentRange } = await fetchRange(url, { offset, end }, signal);
  signal?.throwIfAborted();

  if (body.byteLength !== byteLength) {
    throw new Error(
      `Partial response body has ${body.byteLength} bytes; expected exactly ${byteLength}`,
    );
  }

  retainResourceSize(contentRange?.completeLength, options);

  return new Uint8Array(body);
}

export async function readBoundedRange(
  url: string,
  offset: bigint,
  minLength: bigint,
  maxLength: bigint,
  options?: ExactRangeOptions,
): Promise<Uint8Array> {
  if (minLength <= 0n) {
    throw new RangeError("Minimum range length must be positive");
  }
  const minimumByteLength = unsignedBigIntToNumber(minLength, "Minimum range length");
  const { end, byteLength: maximumByteLength } = validateRange(offset, maxLength);
  if (minLength > maxLength) {
    throw new RangeError("Minimum range length must not exceed maximum range length");
  }

  const signal = options?.signal;
  const minEnd = offset + minLength - 1n;
  const { body, contentRange } = await fetchRange(url, { offset, end, minEnd }, signal);
  signal?.throwIfAborted();

  if (body.byteLength < minimumByteLength || body.byteLength > maximumByteLength) {
    throw new Error(
      `Partial response body has ${body.byteLength} bytes; expected between ${minimumByteLength} and ${maximumByteLength}`,
    );
  }

  // A bounded response can end early at EOF, but its header must still match the body.
  const responseEnd = offset + BigInt(body.byteLength) - 1n;
  validateContentRange(contentRange, offset, responseEnd);
  retainResourceSize(contentRange?.completeLength, options);
  return new Uint8Array(body);
}
