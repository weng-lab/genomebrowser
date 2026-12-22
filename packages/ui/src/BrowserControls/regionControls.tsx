import { useRef, useState, type ComponentProps } from "react";
import {
  Box,
  ButtonBase,
  ClickAwayListener,
  IconButton,
  Snackbar,
  Stack,
  Tooltip,
  Typography,
} from "@mui/material";
import SearchIcon from "@mui/icons-material/Search";
import ContentCopyIcon from "@mui/icons-material/ContentCopy";
import CloseIcon from "@mui/icons-material/Close";
import { formatDisplayRegion, type BrowserStoreInstance } from "@weng-lab/genomebrowser";
import { type Result, GenomeSearch } from "@weng-lab/ui-components";
import { LabeledGroup } from "../LabeledGroup/labeledGroup";

export type RegionControlsProps = {
  browserStore: BrowserStoreInstance;
  search: Pick<ComponentProps<typeof GenomeSearch>, "assembly" | "graphqlUrl" | "queries">;
};

export function RegionControls({ browserStore: useBrowserStore, search }: RegionControlsProps) {
  const region = useBrowserStore((s) => s.region);
  const [editing, setEditing] = useState(false);
  const [message, setMessage] = useState("");
  // GenomeSearch keeps its chosen result while the text changes, and Go submits that result, so
  // Go is enabled only while the text still names the chosen result.
  const [text, setText] = useState("");
  const [chosen, setChosen] = useState<Result | null>(null);
  const canSubmit = chosen !== null && sameText(chosen.title ?? "", text);
  const displayRef = useRef<HTMLButtonElement>(null);
  const coordinates = formatDisplayRegion(region);
  const span = `${(region.end - region.start).toLocaleString("en-US")} bp`;
  function closeEditor(restoreFocus: boolean) {
    setEditing(false);
    setText("");
    setChosen(null);
    if (restoreFocus) requestAnimationFrame(() => displayRef.current?.focus());
  }
  function submit(result: Result) {
    if (!result.domain) return;
    const domain =
      result.type === "Coordinate"
        ? { ...result.domain, start: result.domain.start - 1 }
        : result.domain;
    const mutation = useBrowserStore.getState().setRegion(domain);
    if (!mutation.ok) {
      setMessage(mutation.error);
      return;
    }
    setMessage("");
    closeEditor(true);
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(formatDisplayRegion(region, { grouping: false }));
      setMessage("Region copied");
    } catch {
      setMessage("Could not copy. Click the region to edit or select coordinates.");
    }
  }
  return (
    <LabeledGroup title="Region" sx={{ flex: "1 1 240px", maxWidth: 440 }}>
      <ClickAwayListener onClickAway={() => closeEditor(false)}>
        <Box
          onKeyDown={(event) => {
            if (editing && event.key === "Escape") {
              event.stopPropagation();
              closeEditor(true);
            }
          }}
        >
          <Stack direction="row" alignItems="center" spacing={0.5} sx={{ height: 32 }}>
            {editing ? (
              <GenomeSearch
                {...search}
                onSearchSubmit={submit}
                onResultSelect={(result) => {
                  setChosen(result);
                  setText(result?.title ?? "");
                }}
                size="small"
                sx={{
                  flex: "1 1 0",
                  width: "100%",
                  minWidth: 0,
                  "& .MuiAutocomplete-root": { minWidth: 0, width: "100%" },
                }}
                slots={{ button: IconButton }}
                slotProps={{
                  input: {
                    autoFocus: true,
                    label: `${coordinates} · ${span}`,
                    placeholder: "Region, gene, SNP or cCRE",
                    slotProps: { inputLabel: { shrink: true } },
                    sx: { minWidth: 0, "& .MuiInputBase-root": { height: 32 } },
                  },
                  box: {
                    onInput: (event) => {
                      if (event.target instanceof HTMLInputElement) setText(event.target.value);
                    },
                  },
                  button: {
                    "aria-label": "Go to search result",
                    disabled: !canSubmit,
                    children: <SearchIcon fontSize="small" />,
                  },
                }}
              />
            ) : (
              <Tooltip title="Click to search for a new region" describeChild>
                <ButtonBase
                  ref={displayRef}
                  onClick={() => setEditing(true)}
                  aria-label={`Edit region ${coordinates}`}
                  sx={{
                    flex: 1,
                    overflow: "hidden",
                    minWidth: 0,
                    justifyContent: "flex-start",
                    columnGap: 0.5,
                    borderRadius: 0.5,
                    px: 0.5,
                    py: 0.25,
                    "&:hover": { bgcolor: "action.hover" },
                    "&.Mui-focusVisible": { outline: "2px solid", outlineColor: "primary.main" },
                  }}
                >
                  <Box
                    sx={{
                      display: "flex",
                      alignItems: "baseline",
                      flexWrap: "nowrap",
                      columnGap: 1,
                      textAlign: "left",
                      minWidth: 0,
                    }}
                  >
                    {/* noWrap, not the same styles in sx, so a host theme can style text it
                        clips: one that trims text to its baseline pads noWrap text so commas'
                        tails aren't cut off into periods. */}
                    <Typography
                      variant="body2"
                      noWrap
                      sx={{ fontWeight: 600, fontVariantNumeric: "tabular-nums" }}
                    >
                      {coordinates}
                    </Typography>
                    <Typography
                      variant="caption"
                      color="text.secondary"
                      sx={{ whiteSpace: "nowrap", flexShrink: 0 }}
                    >
                      {span}
                    </Typography>
                  </Box>
                  <SearchIcon
                    fontSize="small"
                    sx={{ ml: "auto", flexShrink: 0, color: "text.secondary" }}
                  />
                </ButtonBase>
              </Tooltip>
            )}
            {editing ? (
              <IconButton
                size="small"
                aria-label="Cancel region search"
                onClick={() => closeEditor(true)}
              >
                <CloseIcon fontSize="small" />
              </IconButton>
            ) : null}
            <Tooltip title="Copy current region">
              <IconButton size="small" aria-label="Copy current region" onClick={() => void copy()}>
                <ContentCopyIcon fontSize="small" />
              </IconButton>
            </Tooltip>
          </Stack>
          <Snackbar
            open={Boolean(message)}
            message={message}
            autoHideDuration={3000}
            onClose={() => setMessage("")}
          />
        </Box>
      </ClickAwayListener>
    </LabeledGroup>
  );
}

/** Whether two search texts match, ignoring case as GenomeSearch does when Enter submits. */
function sameText(a: string, b: string) {
  return a.toLowerCase() === b.toLowerCase();
}
