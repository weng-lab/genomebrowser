/** Account for both column buffers and keys, including empty tiles. */
export class ByteCache<T> {
  private entries = new Map<string, { value: T; bytes: number }>();
  private size = 0;

  constructor(
    private readonly budget: number,
    private readonly maxEntries = 4096,
  ) {}

  has(key: string) {
    return this.entries.has(key);
  }

  get(key: string) {
    const entry = this.entries.get(key);
    if (!entry) return;
    this.entries.delete(key);
    this.entries.set(key, entry);
    return entry.value;
  }

  put(key: string, value: T, payloadBytes: number) {
    const old = this.entries.get(key);
    if (old) {
      this.size -= old.bytes;
      this.entries.delete(key);
    }
    const bytes = payloadBytes + key.length * 2 + 384;
    if (bytes > this.budget) return;
    this.entries.set(key, { value, bytes });
    this.size += bytes;
    while (this.size > this.budget || this.entries.size > this.maxEntries) {
      const oldest = this.entries.keys().next().value!;
      this.size -= this.entries.get(oldest)!.bytes;
      this.entries.delete(oldest);
    }
  }

  *values() {
    for (const item of this.entries.values()) yield item.value;
  }
}
