/** Uncompressed records on chr1 with a chromosome tree and regional index. */
export function singleRecordBigBed(
  columns: string[],
  {
    start = 100,
    end = 200,
    standardColumns = 9,
    autoSql = "",
    additionalRecords = [] as { start: number; end: number; columns: string[] }[],
  } = {},
) {
  const records = [{ start, end, columns }, ...additionalRecords];
  const first = Math.min(...records.map((record) => record.start));
  const last = Math.max(...records.map((record) => record.end));
  const payloads = records.map((record) =>
    new TextEncoder().encode(record.columns.join("\t") + "\0"),
  );
  const dataSize = payloads.reduce((size, payload) => size + 12 + payload.length, 0);
  const dataOffset = 124;
  const indexOffset = dataOffset + dataSize;
  const autoSqlOffset = indexOffset + 84;
  const schema = autoSql ? new TextEncoder().encode(autoSql + "\0") : new Uint8Array(0);
  const bytes = new Uint8Array(autoSqlOffset + schema.length);
  const view = new DataView(bytes.buffer);
  const u16 = (offset: number, value: number) => view.setUint16(offset, value, true);
  const u32 = (offset: number, value: number) => view.setUint32(offset, value, true);
  const u64 = (offset: number, value: number) => view.setBigUint64(offset, BigInt(value), true);
  u32(0, 0x8789f2eb);
  u16(4, 4);
  u64(8, 64);
  u64(16, 116);
  u64(24, indexOffset);
  u16(32, 3 + columns.length);
  u16(34, standardColumns);
  if (autoSql) u64(36, autoSqlOffset);
  u32(64, 0x78ca8c91);
  u32(68, 1);
  u32(72, 8);
  u32(76, 8);
  u64(80, 1);
  bytes[96] = 1;
  u16(98, 1);
  bytes.set(new TextEncoder().encode("chr1"), 100);
  u32(108, 0);
  u32(112, 1_000_000);
  u64(116, payloads.length);
  let offset = dataOffset;
  for (const [index, payload] of payloads.entries()) {
    const { start, end } = records[index];
    u32(offset, 0);
    u32(offset + 4, start);
    u32(offset + 8, end);
    bytes.set(payload, offset + 12);
    offset += 12 + payload.length;
  }
  u32(indexOffset, 0x2468ace0);
  u32(indexOffset + 4, 1);
  u64(indexOffset + 8, 1);
  u32(indexOffset + 20, first);
  u32(indexOffset + 28, last);
  u64(indexOffset + 32, indexOffset);
  u32(indexOffset + 40, 1);
  bytes[indexOffset + 48] = 1;
  u16(indexOffset + 50, 1);
  u32(indexOffset + 56, first);
  u32(indexOffset + 64, last);
  u64(indexOffset + 68, dataOffset);
  u64(indexOffset + 76, dataSize);
  bytes.set(schema, autoSqlOffset);
  return bytes;
}
