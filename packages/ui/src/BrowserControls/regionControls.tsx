import {
  useRef,
  useState,
  type ComponentProps,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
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
import {
  formatDisplayRegion,
  parseDisplayRegion,
  type BrowserStoreInstance,
  type GenomicRegion,
} from "@weng-lab/genomebrowser";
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
  const [text, setText] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const displayRef = useRef<HTMLButtonElement>(null);
  const coordinates = formatDisplayRegion(region);
  const span = `${(region.end - region.start).toLocaleString("en-US")} bp`;
  function closeEditor(restoreFocus: boolean) {
    setEditing(false);
    setText("");
    if (restoreFocus) requestAnimationFrame(() => displayRef.current?.focus());
  }
  function submit(result: Result) {
    if (!result.domain) return;
    goTo(
      result.type === "Coordinate"
        ? { ...result.domain, start: result.domain.start - 1 }
        : result.domain,
    );
  }
  function goTo(domain: GenomicRegion) {
    const mutation = useBrowserStore.getState().setRegion(domain);
    if (!mutation.ok) {
      setMessage(mutation.error);
      return;
    }
    setMessage("");
    closeEditor(true);
  }
  // Enter on typed coordinates goes there without waiting for suggestions, which GenomeSearch
  // would submit only if the text matched a suggestion's comma-grouped title. Text with a colon
  // is a locus, since gene, SNP and cCRE names have none, so a malformed one stays here with its
  // error rather than falling through to a suggestion GenomeSearch read more loosely. Any other
  // text falls through to the list, which picks its highlighted (top) suggestion.
  function handleKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (event.key !== "Enter") return;
    let typed: GenomicRegion | undefined;
    let error = "";
    try {
      typed = parseDisplayRegion(text);
    } catch (caught) {
      if (!text.includes(":")) return;
      error = caught instanceof Error ? caught.message : String(caught);
    }
    event.preventDefault();
    (event as typeof event & { defaultMuiPrevented?: boolean }).defaultMuiPrevented = true;
    if (typed) goTo({ ...typed, chromosome: resolveChromosome(typed.chromosome) });
    else setMessage(error);
  }
  // The store matches chromosomes exactly, but GenomeSearch's suggestions accept `chrx` for
  // `chrX`, so typed text resolves to the assembly's one chromosome that differs only in case.
  function resolveChromosome(chromosome: string) {
    const { chromosomes } = useBrowserStore.getState().assembly;
    if (Object.hasOwn(chromosomes, chromosome)) return chromosome;
    const matches = Object.keys(chromosomes).filter(
      (name) => name.toLowerCase() === chromosome.toLowerCase(),
    );
    return matches.length === 1 ? matches[0] : chromosome;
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
                // Picking a suggestion goes there at once. Null means the text was emptied.
                onResultSelect={(result) => {
                  if (result) submit(result);
                }}
                autoHighlight
                // Keep typed text when focus moves to the Go button.
                clearOnBlur={false}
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
                    inputRef,
                    onKeyDown: handleKeyDown,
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
                    disabled: text.trim() === "",
                    // Keep focus in the box so its list stays open for the Enter below.
                    onMouseDown: (event) => event.preventDefault(),
                    // Go does what Enter does: typed coordinates, else the top suggestion.
                    onClick: () =>
                      inputRef.current?.dispatchEvent(
                        new KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
                      ),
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
