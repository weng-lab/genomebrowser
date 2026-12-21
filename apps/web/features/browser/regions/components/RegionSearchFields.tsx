"use client";

import Autocomplete from "@mui/material/Autocomplete";
import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import {
  formatDisplayRegion,
  normalizeRegion,
  type AssemblyDefinition,
  type GenomicRegion,
} from "@weng-lab/genomebrowser";
import { useEntityAutocomplete, type Result } from "@weng-lab/ui-components";
import { useId, useState } from "react";
import { useOverlayDismissed } from "../../../../shared/ui/OverlayDismissalBoundary";
import { TextField } from "../../../../shared/ui/TextField";
import { regionFromText } from "../regions";
import { FieldGroup } from "./FieldGroup";

/** A region found by its coordinates or a gene's name, and the gene's name when it was one. */
export type FoundRegion = { region: GenomicRegion; gene?: string };

/** A gene suggested for the typed name: its name and span. */
type Gene = { name: string; region: GenomicRegion };

/** The assemblies the gene search covers, by the name it knows each one by. */
const searchAssemblies: Partial<Record<string, "GRCh38" | "mm10">> = {
  hg38: "GRCh38",
  mm10: "mm10",
};

/** The gene search's name for `assembly`, or undefined when it has no genes for it. */
export const geneSearchAssembly = (assembly: AssemblyDefinition) => searchAssemblies[assembly.id];

/** The app's route that relays searches to the lab's gateway with its key. */
const graphqlUrl = "/api/screen-graphql";

/** Text that starts like a locus, such as `chr1:` or `chr11:5,225,001-5,305,000`. */
const startsLikeLocus = /^\S+\s*:/;
/** Text in fields, as a BED line is; gene names have no spaces. */
const hasFields = /\s/;

/** Text that looks like coordinates, even half typed, is read as them and never as a gene. */
const looksLikeCoordinates = (text: string) => {
  const typed = text.trim();
  return startsLikeLocus.test(typed) || hasFields.test(typed);
};

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

type RegionSearchOptions = {
  /** Whether a gene's name can give the region; without it, only coordinates can. */
  genes?: boolean;
};

/**
 * Text being typed for a region, as coordinates or a gene's name, while it is open; the genes
 * its name suggests; and why it is not a region when it is not.
 */
export function useRegionSearch(
  assembly: AssemblyDefinition,
  { genes: byGene = true }: RegionSearchOptions = {},
) {
  const [text, setText] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const searchAssembly = byGene ? geneSearchAssembly(assembly) : undefined;
  // Coordinates, even half typed, never need a search, and nor does an assembly the search lacks.
  const geneName = text !== null && searchAssembly && !looksLikeCoordinates(text) ? text : "";
  const search = useEntityAutocomplete(geneName, {
    queries: ["Gene"],
    assembly: searchAssembly ?? "GRCh38",
    graphqlUrl,
    limit: 5,
  });
  // A failed lookup suggests nothing, not the genes an earlier lookup found.
  const failed = geneName !== "" && !search.loading && search.error !== null;
  const genes = geneName && !failed ? toGenes(search.data ?? [], geneName) : [];
  /** The suggested gene the text names exactly, if any. */
  const named = text === null ? undefined : genes.find((gene) => sameName(gene.name, text));

  return {
    text,
    error,
    // Choosing a suggestion starts a lookup for its full name. Keep the exact match
    // available to Apply, but don't offer the previous suggestions during a lookup.
    genes: search.loading ? [] : genes,
    searchingGenes: searchAssembly !== undefined,
    loading: geneName !== "" && search.loading,
    /** The gene that would name the region if it were applied now. */
    gene: named?.name,
    /** Opens the box at `region`'s coordinates. */
    open: (region: GenomicRegion) => {
      setText(formatDisplayRegion(region));
      setError(null);
    },
    close: () => {
      setText(null);
      setError(null);
    },
    change: (value: string) => {
      setText(value);
      setError(null);
    },
    /** The region the text gives, or undefined after showing why there is none. */
    read: (): FoundRegion | undefined => {
      if (text === null) return undefined;
      const coordinates = regionFromText(text, assembly);
      if (coordinates.ok) return { region: coordinates.region };
      if (!searchAssembly || looksLikeCoordinates(text)) {
        setError(coordinates.error);
        return undefined;
      }
      if (named) {
        const result = normalizeRegion(named.region, assembly);
        if (result.ok && !result.clamped) return { region: result.region, gene: named.name };
        setError(`${named.name} does not lie within ${assembly.id}`);
        return undefined;
      }
      setError(
        search.loading
          ? "Still looking up genes. Try again in a moment."
          : failed
            ? "Gene search is not available right now. Enter coordinates instead."
            : genes.length
              ? "Choose a gene from the suggestions"
              : `No gene in ${assembly.id} is named ${text.trim()}`,
      );
      return undefined;
    },
    /** Shows `error`, such as when the browser refuses the region. */
    fail: (error: string) => setError(error),
  };
}

export type RegionSearch = ReturnType<typeof useRegionSearch>;

/** The search's gene results as genes, the one the text names exactly first. */
function toGenes(results: readonly Result[], text: string): Gene[] {
  const genes = results.flatMap((result) =>
    result.type === "Gene" && result.title && result.domain
      ? // The search gives a gene's span one-based and inclusive, as Ensembl shows it.
        [{ name: result.title, region: { ...result.domain, start: result.domain.start - 1 } }]
      : [],
  );
  return genes.sort((a, b) => Number(sameName(b.name, text)) - Number(sameName(a.name, text)));
}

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

/** Whether the box is open, narrowing it for `RegionSearchFields`. */
export const isSearchOpen = (search: RegionSearch): search is RegionSearch & { text: string } =>
  search.text !== null;
