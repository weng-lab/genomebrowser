import { tokens } from "../../../shared/ui/tokens";
import { useSession } from "../SessionProvider";

/** Whether sessions cannot be created now: they are not ready, or another operation runs. */
export const useCreateDisabled = () =>
  useSession((session) => session.status !== "ready" || session.pending !== undefined);

/** A list of rows, spaced apart. */
export const listSx = { display: "flex", flexDirection: "column", gap: 0.25, py: 0.75 } as const;

/** Text outside a row, lined up with the rows' text and `SectionLabel` above them. */
export const textSx = { px: tokens.space.listInsetX } as const;

/**
 * A clickable menu row: close to the menu's left edge, with a rounded highlight inset
 * from it. The menu's other rows share it.
 */
export const itemSx = { mx: 0.5, px: 1, py: 0.75, borderRadius: 1 } as const;
