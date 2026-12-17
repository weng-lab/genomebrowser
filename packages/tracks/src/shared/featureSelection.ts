import { useState } from "react";
import { useFeatureDetails } from "@weng-lab/genomebrowser";

/**
 * A feature selected for its details. While the host shows feature details, a selection goes
 * to it and `selected` stays empty; otherwise the track shows `selected` itself, such as in a
 * dialog, which a source change closes, even if the original URL is restored.
 */
export function useFeatureSelection<Item>(url: string) {
  const details = useFeatureDetails<Item>();
  const [selection, setSelection] = useState<{ url: string; item: Item }>();
  if (selection && selection.url !== url) setSelection(undefined);

  return {
    selected: selection?.url === url ? selection.item : undefined,
    select: (item: Item) => (details ? details.show(item) : setSelection({ url, item })),
    close: () => setSelection(undefined),
  };
}
