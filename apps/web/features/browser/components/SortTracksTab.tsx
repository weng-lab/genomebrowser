"use client";

import Box from "@mui/material/Box";
import type { TrackStoreInstance } from "@weng-lab/genomebrowser";
import { TrackSortForm, type TrackSortLevel } from "@weng-lab/genomebrowser-ui";
import { useSession } from "../../sessions/SessionProvider";
import { getTrackSortOptions } from "../trackSort";
import { useTabMemory } from "../../../shared/workspace/panels/tabMemory";

/**
 * The right panel tab that sorts the open session's tracks. It stays open after a sort, so the
 * user can see the new order and adjust it. Closing it discards an unapplied draft, and
 * reopening it starts from the last applied sort.
 */
export function SortTracksTab() {
  const stores = useSession((session) => session.active?.stores);
  // The tab opens from the browser's toolbar and closes when the open session changes, so
  // a session is open whenever it shows.
  if (!stores) return null;
  return <SortTracksForm trackStore={stores.useTrackStore} />;
}

function SortTracksForm({ trackStore }: { trackStore: TrackStoreInstance }) {
  const useTrackStore = trackStore;
  // The tab can stay open while tracks change, so the fields it offers follow them.
  const tracks = useTrackStore((state) => state.tracks);
  const order = useTrackStore((state) => state.order);
  const trackSets = useTrackStore((state) => state.trackSets);
  const pinnedTrackIds = useTrackStore((state) => state.pinnedTrackIds);
  const [lastSort, setLastSort] = useTabMemory<readonly TrackSortLevel[]>([]);
  return (
    <Box sx={{ p: 2, flex: 1, minHeight: 0, overflow: "auto" }}>
      <TrackSortForm
        trackStore={trackStore}
        options={getTrackSortOptions({ tracks, order, trackSets, pinnedTrackIds })}
        defaultSort={lastSort}
        onApplied={setLastSort}
      />
    </Box>
  );
}
