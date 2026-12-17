import { Alert, Button, Stack, Typography } from "@mui/material";
import type { TrackStoreInstance } from "@weng-lab/genomebrowser";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { TrackSortOptionPicker } from "./trackSortOptionPicker";
import {
  applyTrackSort,
  trackSortValueTypes,
  type TrackSortDirection,
  type TrackSortOption,
  type TrackSortValueType,
} from "./trackSortOrder";
import { TrackSortPreview } from "./trackSortPreview";
import { TrackSortPriorityList } from "./trackSortPriorityList";

/** One level of a sort, naming its option by ID, so it outlives the option objects. */
export type TrackSortLevel = { id: string; direction: TrackSortDirection };

export type TrackSortFormProps = {
  trackStore: TrackStoreInstance;
  /** The options people can add to the sort, listed in this order. */
  options: readonly TrackSortOption[];
  /**
   * The sort the form starts with, such as the last one applied. Read once, when the form
   * mounts. Levels whose option is not offered drop out, as a level does whenever its option
   * stops being offered.
   */
  defaultSort?: readonly TrackSortLevel[];
  /**
   * Called when the user changes the sort, before it is applied, with its levels: adding,
   * removing, or moving an option, or changing a direction. Not called when a level drops out
   * because its option stops being offered.
   */
  onChange?: (sort: readonly TrackSortLevel[]) => void;
  /** Called after **Apply order** commits the order, with the levels it sorted by. */
  onApplied?: (sort: readonly TrackSortLevel[]) => void;
  /** Adds a Cancel button, which calls it. */
  onCancel?: () => void;
  /**
   * Called when a row starts or stops moving. Escape cancels a move, so a dialog can keep
   * Escape from closing it meanwhile.
   */
  onMovingChange?: (moving: boolean) => void;
};

/**
 * Choose the options to sort tracks by and their priority, then reorder the store's tracks
 * once. `TrackSortDialog` shows it in a dialog; a host can also show it in its own panel,
 * where it stays after applying so the sort can be adjusted and applied again.
 */
export function TrackSortForm(props: TrackSortFormProps) {
  return <TrackSortFormParts {...props} />;
}

/** Places the form's fields and its button row, which `TrackSortForm` stacks. */
type FormLayout = (parts: { fields: ReactNode; actions: ReactNode }) => ReactNode;

const stackLayout: FormLayout = ({ fields, actions }) => (
  <Stack spacing={1.5}>
    {fields}
    {actions}
  </Stack>
);

/**
 * `TrackSortForm` with its parts placed by `layout`, so `TrackSortDialog` can keep its buttons
 * in the dialog's actions, below the scrolling content. Not exported from the package.
 */
export function TrackSortFormParts({
  trackStore,
  options,
  defaultSort = [],
  onChange,
  onApplied,
  onCancel,
  onMovingChange,
  layout = stackLayout,
}: TrackSortFormProps & { layout?: FormLayout }) {
  const useTrackStore = trackStore;
  // Followed, not read once, so the kinds of value stay right while the form stays open. The
  // selector returns a string, so the form renders only when they change, not on each track
  // update, such as a height change while the browser pans.
  const valueTypesKey = useTrackStore((state) => {
    const types = trackSortValueTypes(state, options);
    return JSON.stringify(options.map(({ id }) => types.get(id) ?? []));
  });
  const order = useTrackStore((state) => state.order);
  const hasTrackSets = useTrackStore((state) => state.trackSets.length > 0);
  // Options no longer offered, such as a field whose tracks were removed, drop out.
  const [levels, setLevels] = useState(() =>
    defaultSort.filter(({ id }) => options.some((option) => option.id === id)),
  );
  // Options can stop being offered while the form is open. Their levels drop out of the sort
  // then, rather than hiding and coming back later or being lost on the next reorder.
  const offered = levels.filter(({ id }) => options.some((option) => option.id === id));
  if (offered.length !== levels.length) setLevels(offered);
  // Why the last Apply order changed nothing, until the sort changes or applies.
  const [error, setError] = useState<string>();
  // The track order the last Apply produced, kept until the sort changes or the tracks first
  // move by other means. Moving them back to that order later does not confirm it again.
  const [appliedOrder, setAppliedOrder] = useState<readonly string[]>();
  if (appliedOrder !== undefined && !sameOrder(order, appliedOrder)) setAppliedOrder(undefined);
  const applied = appliedOrder !== undefined;
  const fieldsRef = useRef<HTMLDivElement>(null);
  // Where focus goes once a removed row's Remove button is gone: the next row's option, or
  // the picker when none is left.
  const focusAfterRemove = useRef<{ next: string | undefined }>(undefined);
  useLayoutEffect(() => {
    const pending = focusAfterRemove.current;
    if (pending === undefined) return;
    focusAfterRemove.current = undefined;
    const { next } = pending;
    if (document.activeElement && document.activeElement !== document.body) return;
    const fields = fieldsRef.current;
    const target =
      next === undefined
        ? fields?.querySelector<HTMLElement>('input[role="combobox"]')
        : [...(fields?.querySelectorAll<HTMLElement>("[data-sort-remove]") ?? [])].find(
            (button) => button.dataset.sortRemove === next,
          );
    target?.focus();
  });

  const valueTypes = JSON.parse(valueTypesKey) as TrackSortValueType[][];
  const described = options.map((option, index) => ({
    option,
    id: option.id,
    label: option.label,
    types: valueTypes[index] ?? [],
  }));
  const rows = levels.flatMap(({ id, direction }) => {
    const option = described.find((candidate) => candidate.id === id);
    return option ? [{ ...option, direction }] : [];
  });

  // The levels the last edit left until they commit, so edits in the same event build on one
  // another rather than on the levels this render read.
  const pendingLevels = useRef<TrackSortLevel[]>(undefined);
  useLayoutEffect(() => {
    pendingLevels.current = undefined;
  });
  const edit = (update: (current: TrackSortLevel[]) => TrackSortLevel[]) => {
    const next = update(pendingLevels.current ?? levels);
    pendingLevels.current = next;
    setLevels(next);
    onChange?.(next);
    setAppliedOrder(undefined);
    setError(undefined);
  };
  const add = (id: string) => edit((current) => [...current, { id, direction: "ascending" }]);
  /**
   * Removes a level. Its Remove button goes with its row, so focus moves to the next row's
   * Remove button, or the previous row's for the last row, or the picker once none are left,
   * rather than to the page body.
   */
  const remove = (id: string) => {
    const index = rows.findIndex((row) => row.id === id);
    focusAfterRemove.current = { next: (rows[index + 1] ?? rows[index - 1])?.id };
    edit((current) => current.filter((level) => level.id !== id));
  };
  const reorder = (ids: readonly string[]) =>
    edit((current) => ids.flatMap((id) => current.find((level) => level.id === id) ?? []));
  const setDirection = (id: string, direction: TrackSortDirection) =>
    edit((current) => current.map((level) => (level.id === id ? { ...level, direction } : level)));

  const apply = () => {
    const result = applyTrackSort(trackStore, rows);
    // `reorderTracks` can refuse an invalid order; nothing is applied then.
    if (!result.ok) {
      setAppliedOrder(undefined);
      setError(result.error);
      return;
    }
    setError(undefined);
    setAppliedOrder(trackStore.getState().order);
    onApplied?.(rows.map(({ id, direction }) => ({ id, direction })));
  };

  const fields = (
    <Stack ref={fieldsRef} spacing={1.5}>
      <Typography variant="body2" color="text.secondary">
        Drag options to set priority. Lower options break ties. Tracks without a value go last.
      </Typography>
      {hasTrackSets && (
        <Typography variant="body2" color="text.secondary">
          Track sets move together using their first track's values.
        </Typography>
      )}
      <TrackSortOptionPicker
        options={described}
        includedIds={levels.map(({ id }) => id)}
        onAdd={add}
      />
      <TrackSortPriorityList
        options={rows}
        onReorder={reorder}
        onDirectionChange={setDirection}
        onRemove={remove}
        onMovingChange={onMovingChange}
      />
      <TrackSortPreview trackStore={trackStore} rules={rows} />
      {applied && (
        <Typography component="output" variant="caption" color="text.secondary">
          Order applied.
        </Typography>
      )}
      {error && (
        <Alert severity="error" sx={{ py: 0 }}>
          {error}
        </Alert>
      )}
    </Stack>
  );
  const actions = (
    <Stack direction="row" spacing={1} sx={{ justifyContent: "flex-end" }}>
      {onCancel && <Button onClick={onCancel}>Cancel</Button>}
      <Button variant="contained" disabled={rows.length === 0} onClick={apply}>
        Apply order
      </Button>
    </Stack>
  );
  return <>{layout({ fields, actions })}</>;
}

function sameOrder(a: readonly string[], b: readonly string[]) {
  return a.length === b.length && a.every((id, index) => id === b[index]);
}
