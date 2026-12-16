import { useState } from "react";

/** Discard open details on a source change, even if the original URL is restored. */
export function useFeatureSelection<Item>(url: string) {
  const [selection, setSelection] = useState<{ url: string; item: Item }>();
  if (selection && selection.url !== url) {
    setSelection(undefined);
  }

  return {
    selected: selection?.url === url ? selection.item : undefined,
    select: (item: Item) => setSelection({ url, item }),
    close: () => setSelection(undefined),
  };
}
