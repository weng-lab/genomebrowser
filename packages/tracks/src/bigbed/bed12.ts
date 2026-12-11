export type Bed12Interval = {
  start: number;
  end: number;
  thickStart: number;
  thickEnd: number;
  blockCount: number;
  blockSizes: number[];
  chromStarts: number[];
};

/** Returns the genomic pieces used by BED12 drawing and interval coverage. */
export function bed12Blocks(item: Bed12Interval) {
  const blocks = item.chromStarts.slice(0, item.blockCount).flatMap((offset, index) => {
    const size = item.blockSizes[index];
    if (size === undefined || size <= 0) {
      return [];
    }
    const start = item.start + offset;
    const end = Math.min(item.end, start + size);
    return start < end ? [{ start, end }] : [];
  });
  return blocks.length > 0
    ? blocks
    : [{ start: item.start, end: Math.max(item.end, item.start + 1) }];
}
