import type { GridFilterModel } from "@mui/x-data-grid-premium";
import { useCallback, useState } from "react";

/**
 * How each filtered column's values were read when its filter was set, by column, and what to call
 * as the filters change, with how the columns read theirs now. A column whose kind is guessed from
 * its values keeps its kind while it's filtered, as the grid throws when an edit turns the column
 * into one without the filter's operator.
 */
export function useFilteredKinds<Kind>() {
  const [kinds, setKinds] = useState<ReadonlyMap<string, Kind>>(new Map());
  const follow = useCallback(
    ({ items }: GridFilterModel, kindOf: (column: string) => Kind | undefined) =>
      setKinds(
        (current) =>
          new Map(
            items.flatMap(({ field }): [string, Kind][] => {
              const kind = current.get(field) ?? kindOf(field);
              return kind === undefined ? [] : [[field, kind]];
            }),
          ),
      ),
    [],
  );
  return [kinds, follow] as const;
}
