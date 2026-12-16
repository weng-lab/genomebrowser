import { useRef, useState } from "react";

/**
 * Compose accepted edits even when multiple fields commit before the host
 * re-renders. A replacement from the host starts a new revision, including
 * when it restores a previously used object. Rejected drafts stay in the field.
 */
export function useSettingsEditor<Source extends object, Value>(
  source: Source,
  reconcile: (source: Source, previous?: Value) => Value,
) {
  const [editor, setEditor] = useState(() => ({ source, revision: 0, value: reconcile(source) }));
  const latest = useRef(editor);
  const current =
    editor.source === source
      ? editor
      : { source, revision: editor.revision + 1, value: reconcile(source, editor.value) };
  if (current !== editor) {
    setEditor(current);
  }

  return {
    value: current.value,
    read() {
      return latest.current.revision === current.revision ? latest.current.value : current.value;
    },
    accept(value: Value) {
      const next = { ...current, value };
      latest.current = next;
      setEditor(next);
    },
  };
}
