"use client";

import Add from "@mui/icons-material/Add";
import type { BrowserStoreInstance, GenomicRegion } from "@weng-lab/genomebrowser";
import { useRef, useState } from "react";
import { Button } from "../../../../shared/ui/Button";
import { FormCard, FormCardActions } from "../../../../shared/ui/FormCard";
import { TextField } from "../../../../shared/ui/TextField";
import { isSearchOpen, useRegionSearch } from "../useRegionSearch";
import { RegionSearchFields } from "./RegionSearchFields";

type AddRegionFormProps = {
  id: string;
  browserStore: BrowserStoreInstance;
  /** The name the region takes when the field is left blank. */
  defaultName: string;
  /** Saves `region` as a region named `name`, which may be blank. */
  onAdd: (name: string, region: GenomicRegion) => void;
  onCancel: () => void;
};

/**
 * The Regions section's form for a new region: its name, then saving the current view, or a
 * region typed in one box: coordinates, which start as the view's and may be on any
 * chromosome, or a gene's name, whose span the region takes and whose name it takes when it
 * has no other.
 */
export function AddRegionForm({
  id,
  browserStore,
  defaultName,
  onAdd,
  onCancel,
}: AddRegionFormProps) {
  const [name, setName] = useState("");
  const useBrowserStore = browserStore;
  const assembly = useBrowserStore((state) => state.assembly);
  // While open, the form submits the box instead of the view.
  const search = useRegionSearch(assembly);
  const refocus = useRef(false);

  const submit = () => {
    if (!isSearchOpen(search)) return onAdd(name, browserStore.getState().region);
    const found = search.read();
    if (found) onAdd(name.trim() || (found.gene ?? ""), found.region);
  };
  const closeSearch = () => {
    refocus.current = true;
    search.close();
  };

  return (
    <FormCard id={id} label="Add region" onSubmit={submit} onCancel={onCancel}>
      <TextField
        label="Region name"
        // A gene names the region unless it is given another name.
        placeholder={search.gene ?? defaultName}
        value={name}
        onChange={(event) => setName(event.target.value)}
        size="small"
        fullWidth
        // oxlint-disable-next-line jsx-a11y/no-autofocus -- The form opens, from the user's click, to name the region.
        autoFocus
        slotProps={{ inputLabel: { shrink: true } }}
      />
      {isSearchOpen(search) ? (
        <RegionSearchFields search={search} onCancel={closeSearch} />
      ) : (
        <>
          <Button
            ref={(button) => {
              // Back from the box, focus returns to what opened it.
              if (button && refocus.current) {
                refocus.current = false;
                button.focus();
              }
            }}
            size="small"
            startIcon={<Add />}
            onClick={() => search.open(browserStore.getState().region)}
            sx={{ alignSelf: "flex-start" }}
          >
            {search.searchingGenes ? "Add by coordinates or gene" : "Add by coordinates"}
          </Button>
          <FormCardActions submitLabel="Add current region" onCancel={onCancel} />
        </>
      )}
    </FormCard>
  );
}
