import PushPinIcon from "@mui/icons-material/PushPin";
import { Box, Stack, Typography } from "@mui/material";
import type { TrackStoreInstance } from "@weng-lab/genomebrowser";
import { existing } from "../invariants";
import { getTrackSortOrder } from "./trackSortOrder";
import type { TrackSortRule } from "./trackSortOrder";

/** Keep track edits such as renames local to the preview while the rules stay the same. */
export function TrackSortPreview({
  trackStore: useTrackStore,
  rules,
}: {
  trackStore: TrackStoreInstance;
  rules: readonly TrackSortRule[];
}) {
  const tracks = useTrackStore((state) => state.tracks);
  const order = useTrackStore((state) => state.order);
  const trackSets = useTrackStore((state) => state.trackSets);
  const pinnedTrackIds = useTrackStore((state) => state.pinnedTrackIds);
  const { ids, byId, pinnedCount } = getTrackSortOrder(
    { tracks, order, trackSets, pinnedTrackIds },
    rules,
  );
  if (ids.length === 0) {
    return null;
  }

  return (
    <Stack spacing={1}>
      <Stack direction="row" sx={{ alignItems: "center", justifyContent: "space-between" }}>
        <Typography component="h3" variant="subtitle2" sx={{ fontWeight: "fontWeightBold" }}>
          {rules.length ? "Order preview" : "Current order"}
        </Typography>
        <Typography variant="caption" color="text.secondary">
          {ids.length} {ids.length === 1 ? "track" : "tracks"}
        </Typography>
      </Stack>
      <Box
        component="ol"
        aria-label="Track order preview"
        tabIndex={0}
        sx={{
          typography: "body2",
          maxHeight: "min(12rem, 30vh)",
          overflowY: "auto",
          overflowWrap: "anywhere",
          paddingInlineStart: `calc(${String(ids.length).length}ch + 1em)`,
          "& li": { py: 0.25 },
          "& li::marker": { color: "text.secondary", fontVariantNumeric: "tabular-nums" },
        }}
      >
        {ids.map((id, index) => {
          const { title, color } = existing(byId, id).base;
          return (
            <li key={id}>
              <Stack direction="row" spacing={1} sx={{ alignItems: "baseline" }}>
                <Box
                  aria-hidden
                  style={{ backgroundColor: color }}
                  sx={{ width: 10, height: 10, flexShrink: 0, borderRadius: 0.5 }}
                />
                <span>{title}</span>
                {index < pinnedCount && (
                  <PushPinIcon
                    titleAccess="Pinned"
                    sx={{ alignSelf: "center", fontSize: 16, color: "text.secondary" }}
                  />
                )}
              </Stack>
            </li>
          );
        })}
      </Box>
    </Stack>
  );
}
