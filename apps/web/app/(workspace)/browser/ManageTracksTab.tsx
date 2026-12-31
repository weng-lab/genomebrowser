"use client";

import type { TrackSortRule } from "@weng-lab/genomebrowser";
import { useCallback, useMemo, useState, useSyncExternalStore } from "react";
import { useShallow } from "zustand/react/shallow";
import { TrackSortForm, type TrackSortLevel } from "@weng-lab/genomebrowser-ui";
import { z } from "zod";
import { useKeepTab, useOpenTab } from "../../../shared/workspace/panels/rightTabs";
import { useTabMemory } from "../../../shared/workspace/panels/tabMemory";
import {
  ManageTracksPanel,
  type ManageTracksPanelProps,
} from "../../../features/browser/manageTracks/components/ManageTracksPanel";
import { browserTabs } from "../../../features/browser/panels";
import { getTrackSortOptions } from "../../../features/browser/trackSort";
import { useAgentControlHandle } from "../../../features/mcp/RemoteControlProvider";
import { BrowserToolTab } from "./BrowserToolTab";

/** The last applied sort, as the tab remembers it. */
const lastSortSchema = z
  .array(z.object({ id: z.string(), direction: z.enum(["ascending", "descending"]) }))
  .readonly() satisfies z.ZodType<readonly TrackSortLevel[]>;

/**
 * The right panel tab that manages the open session's tracks: lists them with their track
 * sets, sorts them, groups them in new sets, and removes them. While the sort form is open, the
 * list shows the order the sort gives until it is applied, which closes the form, or
 * discarded. Changing the sort keeps the tab if it is a preview, so opening another tab cannot
 * discard the draft, as does opening a track's settings from it, which open beside it. Closing
 * it discards an unapplied draft, and reopening it starts from the last applied sort.
 */
export function ManageTracksTab() {
  const openTab = useOpenTab();
  const keepTab = useKeepTab();
  // Whether control is held, and not whether the agent can be stopped, which the panel ignores.
  const control = useAgentControlHandle();
  const locked = useSyncExternalStore(control.subscribe, control.held, control.held);
  // Settings open beside the tab, which a preview would give its place to, so it keeps itself.
  const openTrackSettings = useCallback(
    (trackId: string) => {
      keepTab();
      openTab(browserTabs.trackSettings(trackId));
    },
    [keepTab, openTab],
  );
  const openTrackSetSettings = useCallback(
    (trackSetId: string) => {
      keepTab();
      openTab(browserTabs.trackSetSettings(trackSetId));
    },
    [keepTab, openTab],
  );
  return (
    <BrowserToolTab changesSession padded={false}>
      {(stores) => (
        <SortedManageTracksPanel
          trackStore={stores.useTrackStore}
          onOpenTrackSettings={openTrackSettings}
          onOpenTrackSetSettings={openTrackSetSettings}
          locked={locked}
          canChange={() => !control.held()}
        />
      )}
    </BrowserToolTab>
  );
}

/**
 * The panel with the sort form, which share the draft sort: the form edits it, and the panel
 * shows the order it gives, applies it, or discards it.
 */
function SortedManageTracksPanel({
  trackStore,
  ...panelProps
}: Omit<ManageTracksPanelProps, "sortForm" | "sortRules" | "onSortApplied" | "onSortDiscarded">) {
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
  // Starts from the last applied sort, and lasts while the tab stays open.
  const [sort, setSort] = useState(lastSort);
  // A level whose option stops being offered, such as a field whose tracks were removed, sorts
  // nothing and the form hides it. It comes back with the option, as after Undo, unless the user
  // edits the sort first: the form reports its levels without it.
  const rules = useMemo(
    () =>
      sort.flatMap(({ id, direction }): TrackSortRule[] => {
        const option = options.find((candidate) => candidate.id === id);
        return option ? [{ option, direction }] : [];
      }),
    [sort, options],
  );
  const keepTab = useKeepTab();
  return (
    <ManageTracksPanel
      {...panelProps}
      trackStore={trackStore}
      sortForm={
        <TrackSortForm
          trackStore={trackStore}
          options={options}
          sort={sort}
          onChange={(next) => {
            setSort(next);
            keepTab();
          }}
          preview={false}
          applyButton={false}
        />
      }
      sortRules={rules}
      onSortApplied={() =>
        setLastSort(rules.map(({ option, direction }) => ({ id: option.id, direction })))
      }
      onSortDiscarded={() => setSort([])}
    />
  );
}
