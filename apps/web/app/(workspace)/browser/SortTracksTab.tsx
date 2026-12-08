"use client";

import type { TrackStoreInstance } from "@weng-lab/genomebrowser";
import { TrackSortForm, type TrackSortLevel } from "@weng-lab/genomebrowser-ui";
import { z } from "zod";
import { useTabMemory } from "../../../shared/workspace/panels/tabMemory";
import { getTrackSortOptions } from "../../../features/browser/trackSort";
import { BrowserToolTab } from "./BrowserToolTab";

/** The last applied sort, as the tab remembers it. */
const lastSortSchema = z
  .array(z.object({ id: z.string(), direction: z.enum(["ascending", "descending"]) }))
  .readonly() satisfies z.ZodType<readonly TrackSortLevel[]>;

/**
 * The right panel tab that sorts the open session's tracks. It stays open after a sort, so the
 * user can see the new order and adjust it. Closing it discards an unapplied draft, and
 * reopening it starts from the last applied sort.
 */
export function SortTracksTab() {
  return (
    <BrowserToolTab changesSession>
      {(stores) => <SortTracksForm trackStore={stores.useTrackStore} />}
    </BrowserToolTab>
  );
}

function SortTracksForm({ trackStore }: { trackStore: TrackStoreInstance }) {
  const useTrackStore = trackStore;
  // The tab can stay open while tracks change, so the fields it offers follow them.
  const tracks = useTrackStore((state) => state.tracks);
  const order = useTrackStore((state) => state.order);
  const trackSets = useTrackStore((state) => state.trackSets);
  const pinnedTrackIds = useTrackStore((state) => state.pinnedTrackIds);
  const [lastSort, setLastSort] = useTabMemory<readonly TrackSortLevel[]>([], lastSortSchema);
  return (
    <TrackSortForm
      trackStore={trackStore}
      options={getTrackSortOptions({ tracks, order, trackSets, pinnedTrackIds })}
      defaultSort={lastSort}
      onApplied={setLastSort}
    />
  );
}
