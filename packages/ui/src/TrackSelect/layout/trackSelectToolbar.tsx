import Autocomplete from "@mui/material/Autocomplete";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { getFieldLabel } from "../collection/collectionColumns";
import type { TrackSelectColumnOverrides } from "../collection/collectionColumns";
import { useTrackSelect } from "../session/trackSelectContext";

export function TrackSelectToolbar({
  columnOverrides,
}: {
  columnOverrides?: TrackSelectColumnOverrides;
}) {
  const { state, actions } = useTrackSelect();
  const { collections, screen, activeCollection, activeGrouping } = state;

  return (
    <Box
      display="flex"
      justifyContent="space-between"
      alignItems="center"
      sx={{ mb: 2, gap: 1, flexWrap: "wrap" }}
    >
      {screen === "collection-detail" && collections.length > 1 ? (
        <Button size="small" onClick={actions.backToCollections}>
          Back to Collections
        </Button>
      ) : (
        <Box />
      )}
      {screen === "collection-detail" && activeCollection ? (
        <Typography
          variant="body2"
          color="text.secondary"
          sx={{
            mx: { xs: 0, sm: 2 },
            flex: { xs: "1 1 100%", sm: 1 },
            minWidth: 0,
            overflowWrap: "anywhere",
          }}
        >
          {activeCollection.label} · {activeCollection.assembly}
        </Typography>
      ) : null}
      {screen === "collection-detail" && activeCollection && activeCollection.fields.length > 0 ? (
        // Fields are added outermost first; the grid's column menus change the same grouping.
        <Autocomplete
          multiple
          size="small"
          filterSelectedOptions
          options={activeCollection.fields}
          value={activeGrouping}
          onChange={(_event, grouping) => actions.setGrouping(grouping)}
          getOptionLabel={(field) => getFieldLabel(activeCollection.id, field, columnOverrides)}
          renderInput={(params) => <TextField {...params} label="Group by" />}
          sx={{ minWidth: 240, maxWidth: 480 }}
        />
      ) : null}
    </Box>
  );
}
