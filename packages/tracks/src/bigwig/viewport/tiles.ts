import { createBigWigFile, type BigWigFile } from "@weng-lab/genomic-reader";
import { selectZoomLevel } from "../../shared/selectZoomLevel";
import { ByteCache } from "./cache";
import { pack, project, type Tile } from "./columns";
import type { WindowRequest } from "./protocol";

const TILE_BUDGET = 48 * 1024 * 1024;
const MAX_READERS = 32;

type Reader = { file: BigWigFile; levels: SharedRead<readonly number[]> };
type Batch = SharedRead<Tile[]> & { start: number; end: number };
type SharedRead<T> = {
  controller: AbortController;
  users: number;
  result: Promise<T>;
};

/** Stop a shared range read only after its last interested row goes away. */
function join<T>(batch: SharedRead<T>, signal: AbortSignal) {
  return new Promise<T>((resolve, reject) => {
    batch.users++;
    function leave() {
      signal.removeEventListener("abort", cancel);
      batch.users--;
    }
    function cancel() {
      leave();
      if (batch.users === 0) batch.controller.abort();
      reject(signal.reason);
    }
    signal.addEventListener("abort", cancel, { once: true });
    batch.result.then(
      (value) => {
        if (!signal.aborted) {
          leave();
          resolve(value);
        }
      },
      (error: unknown) => {
        if (!signal.aborted) {
          leave();
          reject(error);
        }
      },
    );
  });
}

export function createTiles() {
  const readers = new Map<string, Reader>();
  const tiles = new ByteCache<Tile>(TILE_BUDGET);
  const pending = new Map<string, Batch>();

  function source(url: string) {
    let reader = readers.get(url);
    readers.delete(url);
    if (!reader || reader.levels.controller.signal.aborted) {
      const file = createBigWigFile({ url });
      const controller = new AbortController();
      const result = file.getZoomLevels({ signal: controller.signal });
      reader = { file, levels: { controller, result, users: 0 } };
      // Metadata is shared by every request on this source. A transient
      // failure must not poison the file handle for subsequent attempts.
      result.catch(() => {
        if (readers.get(url) === reader) readers.delete(url);
      });
    }
    readers.set(url, reader);
    if (readers.size > MAX_READERS) readers.delete(readers.keys().next().value!);
    return reader;
  }

  return async function read(request: WindowRequest, signal: AbortSignal) {
    const { region, width, priority, url, assembly, limit } = request;
    signal.throwIfAborted();
    const reader = source(url);
    const levels = await join(reader.levels, signal);
    signal.throwIfAborted();
    const size = region.end - region.start;
    // Overviews tolerate a coarser native summary. Never speculatively
    // download a whole unindexed chromosome for a file without zooms.
    const reduction =
      priority === "overview"
        ? (selectZoomLevel(levels, size, Math.floor(width / 3)) ??
          (size > 262144 ? levels[0] : undefined))
        : selectZoomLevel(levels, size, Math.floor(width));
    if (priority !== "visible" && !reduction && size > 262144) return null;
    const span = reduction ? reduction * 2048 : 32768;
    const prefix = JSON.stringify([url, assembly, limit, region.chromosome, reduction ?? 0, span]);
    const key = (index: number) => prefix + ":" + index;
    const first = Math.floor(region.start / span);
    const last = Math.floor((region.end - 1) / span);
    const projection = priority === "prefetch" ? null : project(request);

    // Contiguous misses use one reader call. Cap unzoomed batches so a file
    // with no summary pyramid cannot make the transient record list unbounded.
    function startBatch(start: number) {
      let end = start;
      const count = reduction ? 16 : 6;
      while (
        end < last &&
        end + 1 < start + count &&
        !pending.has(key(end + 1)) &&
        !tiles.has(key(end + 1))
      )
        end++;
      const controller = new AbortController();
      const options = { signal: controller.signal };
      const range = {
        chromosome: region.chromosome,
        start: start * span,
        end: Math.min(limit, (end + 1) * span),
      };
      const rows = reduction
        ? reader.file.readZoomLevel(range, reduction, options)
        : reader.file.read(range, options);
      const result = rows
        .then((records) => {
          controller.signal.throwIfAborted();
          const batchTiles: Tile[] = [];
          let position = 0;
          for (let i = start; i <= end; i++) {
            const left = i * span,
              right = left + span;
            while (position < records.length && records[position].end <= left) position++;
            const overlapping = [];
            for (let j = position; j < records.length && records[j].start < right; j++) {
              if (records[j].end > left) overlapping.push(records[j]);
            }
            const tile = pack(overlapping);
            tiles.put(key(i), tile, tile.starts.byteLength * 4);
            batchTiles.push(tile);
          }
          return batchTiles;
        })
        .finally(() => {
          for (let i = start; i <= end; i++)
            if (pending.get(key(i)) === batch) pending.delete(key(i));
        });
      const batch: Batch = { start, end, users: 0, controller, result };
      for (let i = start; i <= end; i++) pending.set(key(i), batch);
      return batch;
    }

    const append = (tile: Tile, index: number) =>
      projection?.append(tile, index === first ? 0 : index * span);
    for (let i = first; i <= last;) {
      signal.throwIfAborted();
      const tile = tiles.get(key(i));
      if (tile) {
        append(tile, i++);
        continue;
      }
      const active = pending.get(key(i));
      const batch = active && !active.controller.signal.aborted ? active : startBatch(i);
      // Serialize batches within a job to bound transient decoded records.
      // The scheduler already overlaps independent windows and files.
      // react-doctor-disable-next-line react-doctor/async-await-in-loop
      const loaded = await join(batch, signal);
      signal.throwIfAborted();
      while (i <= last && i <= batch.end) {
        append(loaded[i - batch.start], i);
        i++;
      }
    }
    return projection?.finish() ?? null;
  };
}
