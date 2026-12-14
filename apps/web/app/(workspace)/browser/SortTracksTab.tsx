"use client";

import type { TrackStoreInstance } from "@weng-lab/genomebrowser";
import { useMemo } from "react";
import { useShallow } from "zustand/react/shallow";
import { TrackSortForm, type TrackSortLevel } from "@weng-lab/genomebrowser-ui";
import { z } from "zod";
import { useKeepTab } from "../../../shared/workspace/panels/rightTabs";
import { useTabMemory } from "../../../shared/workspace/panels/tabMemory";
import { getTrackSortOptions } from "../../../features/browser/trackSort";
import { BrowserToolTab } from "./BrowserToolTab";

/** The last applied sort, as the tab remembers it. */
const lastSortSchema = z
  .array(z.object({ id: z.string(), direction: z.enum(["ascending", "descending"]) }))
  .readonly() satisfies z.ZodType<readonly TrackSortLevel[]>;

/**
 * The right panel tab that sorts the open session's tracks. It stays open after a sort, so the
 * user can see the new order and adjust it. Changing the sort keeps the tab if it is a preview,
 * so opening another tab cannot discard the draft. Closing it discards an unapplied draft, and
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
  // The tab can stay open while tracks change, so the fields it offers follow them. It
  // subscribes to their ids alone, so a track update that offers the same fields, such as a
  // height change while the browser pans, doesn't render the tab, even behind another tab.
  const optionIds = useTrackStore(
    useShallow((state) => getTrackSortOptions(state).map(({ id }) => id)),
  );
  // Built again only when the ids change. An option reads its value from the track it's given,
  // so options built from an earlier state with the same ids sort the current tracks correctly.
  const options = useMemo(() => {
    const offered = new Set(optionIds);
    return getTrackSortOptions(trackStore.getState()).filter(({ id }) => offered.has(id));
  }, [trackStore, optionIds]);
  const [lastSort, setLastSort] = useTabMemory<readonly TrackSortLevel[]>([], lastSortSchema);
  const keepTab = useKeepTab();
  return (
    <TrackSortForm
      trackStore={trackStore}
      options={options}
      defaultSort={lastSort}
      onChange={keepTab}
      onApplied={setLastSort}
    />
  );
}
