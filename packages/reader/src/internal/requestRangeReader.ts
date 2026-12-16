import { readBoundedRange, readExactRange } from "./httpRange";
import type { ExactRangeOptions } from "./httpRange";

export type BufferedRange = { offset: bigint; bytes: Uint8Array };

export class RequestRangeReader {
  readonly #url: string;
  readonly #options: ExactRangeOptions | undefined;
  readonly #buffered: BufferedRange | undefined;

  constructor(url: string, options?: ExactRangeOptions, buffered?: BufferedRange) {
    this.#url = url;
    this.#options = options;
    this.#buffered = buffered;
  }

  static async withPrefix(
    url: string,
    minLength: bigint,
    maxLength: bigint,
    options?: ExactRangeOptions,
  ): Promise<RequestRangeReader> {
    const bytes = await readBoundedRange(url, 0n, minLength, maxLength, options);
    return new RequestRangeReader(url, options, { offset: 0n, bytes });
  }

  get resourceSize(): bigint | undefined {
    return this.#options?.metadata?.resourceSize;
  }

  get signal(): AbortSignal | undefined {
    return this.#options?.signal;
  }

  /** Copy the available bytes starting at offset, stopping before end, without fetching. */
  copyBufferedRange(offset: bigint, end: bigint): BufferedRange | undefined {
    const bytes = this.#coveredSlice(offset, 1n, end - offset);
    return bytes && { offset, bytes };
  }

  async readExact(offset: bigint, length: bigint): Promise<Uint8Array> {
    this.signal?.throwIfAborted();
    const covered = this.#coveredSlice(offset, length, length);
    if (covered !== undefined) {
      return covered;
    }
    return readExactRange(this.#url, offset, length, this.#options);
  }

  async readBounded(offset: bigint, minLength: bigint, maxLength: bigint): Promise<Uint8Array> {
    this.signal?.throwIfAborted();
    const covered = this.#coveredSlice(offset, minLength, maxLength);
    if (covered !== undefined) {
      return covered;
    }
    return readBoundedRange(this.#url, offset, minLength, maxLength, this.#options);
  }

  #coveredSlice(offset: bigint, minLength: bigint, maxLength: bigint): Uint8Array | undefined {
    const range = this.#buffered;
    if (!range || offset < range.offset || minLength <= 0n || maxLength < minLength) {
      return undefined;
    }

    const start = offset - range.offset;
    const availableLength = BigInt(range.bytes.byteLength) - start;
    if (availableLength < minLength) {
      return undefined;
    }
    const byteLength = availableLength < maxLength ? availableLength : maxLength;
    return range.bytes.slice(Number(start), Number(start + byteLength));
  }
}
