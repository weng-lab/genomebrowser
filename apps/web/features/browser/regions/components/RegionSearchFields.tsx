"use client";

import Autocomplete from "@mui/material/Autocomplete";
import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import { formatDisplayRegion } from "@weng-lab/genomebrowser";
import { useId, useState } from "react";
import { useOverlayDismissed } from "../../../../shared/ui/OverlayDismissalBoundary";
import { TextField } from "../../../../shared/ui/TextField";
import type { Gene, RegionSearch } from "../useRegionSearch";
import { FieldGroup } from "./FieldGroup";

type RegionSearchFieldsProps = {
  search: RegionSearch & { text: string };
  /** Called by Escape, and by Cancel, which close the box but not what holds it. */
  onCancel: () => void;
  /** Draws a border around the box, to set it apart within a larger form. */
  framed?: boolean;
};

/**
 * One box for a region, by coordinates such as `chr11:5,225,001-5,305,000`, pasted whole, or by
 * a gene's name, which suggests genes as it is typed; why it does not apply; then Apply and
 * Cancel.
 */
export function RegionSearchFields({ search, onCancel, framed }: RegionSearchFieldsProps) {
  const { text, error, genes, loading, change, searchingGenes } = search;
  const dismissed = useOverlayDismissed();
  const [open, setOpen] = useState(false);
  if (dismissed && open) setOpen(false);
  const errorId = useId();
  const label = searchingGenes ? "Coordinates or gene" : "Coordinates";
  return (
    <FieldGroup
      label={label}
      error={error ? { id: errorId, text: error } : null}
      onCancel={onCancel}
      framed={framed}
    >
      <Autocomplete<Gene, false, false, true>
        freeSolo
        open={open && !dismissed}
        onOpen={() => {
          if (!dismissed) setOpen(true);
        }}
        onClose={() => setOpen(false)}
        options={genes}
        inputValue={text}
        onInputChange={(_event, value, reason) => {
          // Choosing a gene puts its name in the box, which then names it exactly.
          if (reason !== "reset" || value) change(value);
        }}
        getOptionLabel={(option) => (typeof option === "string" ? option : option.name)}
        // The search has already matched the genes to the text.
        filterOptions={(options) => options}
        loading={loading}
        loadingText="Looking up genes…"
        renderOption={({ key, ...props }, gene) => (
          <Box component="li" key={key} {...props}>
            <Box>
              <Typography variant="body2" sx={{ fontStyle: "italic", fontWeight: 600 }}>
                {gene.name}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                {formatDisplayRegion(gene.region)}
              </Typography>
            </Box>
          </Box>
        )}
        renderInput={({ InputProps, InputLabelProps, inputProps, ...params }) => (
          <TextField
            {...params}
            label={label}
            placeholder={searchingGenes ? "chr11:5,225,001-5,305,000 or SOX2" : undefined}
            size="small"
            error={error !== null}
            // oxlint-disable-next-line jsx-a11y/no-autofocus -- The user's click opened the box to give a region.
            autoFocus
            inputRef={selectOnOpen}
            slotProps={{
              inputLabel: { ...InputLabelProps, shrink: true },
              input: { ...InputProps, sx: { fontFamily: "monospace" } },
              htmlInput: {
                ...inputProps,
                spellCheck: false,
                "aria-describedby": error ? errorId : undefined,
              },
            }}
          />
        )}
      />
    </FieldGroup>
  );
}

/** Selects the coordinates the box opens with, so pasting a region or typing a gene replaces them. */
const selectOnOpen = (input: HTMLInputElement | null) => input?.select();
