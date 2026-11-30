"use client";

import TextField from "@mui/material/TextField";
import {
  formatDisplayRegion,
  type AssemblyDefinition,
  type GenomicRegion,
} from "@weng-lab/genomebrowser";
import { useId, useState } from "react";
import { regionFromText } from "../regions";
import { FieldGroup } from "./FieldGroup";

/**
 * Coordinates being typed for a region, as one box of text, while they are open, and why they
 * are not a region when they are not.
 */
export function useCoordinates() {
  const [text, setText] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  return {
    text,
    error,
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
    /** The typed region, or undefined after showing why there is none. */
    read: (assembly: AssemblyDefinition) => {
      if (text === null) return undefined;
      const result = regionFromText(text, assembly);
      if (result.ok) return result.region;
      setError(result.error);
      return undefined;
    },
    /** Shows `error`, such as when the browser refuses the region. */
    fail: (error: string) => setError(error),
  };
}

export type Coordinates = ReturnType<typeof useCoordinates>;

type CoordinateFieldsProps = {
  coordinates: Coordinates & { text: string };
  /** Called by Escape, and by Cancel, which close the coordinates but not what holds them. */
  onCancel: () => void;
  /** Draws a border around the fields, to set them apart within a larger form. */
  framed?: boolean;
};

/**
 * One box for a region's coordinates, such as `chr11:5,225,001-5,305,000`, so they can be pasted
 * whole; the error that keeps them from applying; then Apply and Cancel.
 */
export function CoordinateFields({ coordinates, onCancel, framed = true }: CoordinateFieldsProps) {
  const { text, error, change } = coordinates;
  const errorId = useId();
  return (
    <FieldGroup
      label="Coordinates"
      error={error ? { id: errorId, text: error } : null}
      onCancel={onCancel}
      framed={framed}
    >
      <TextField
        label="Coordinates"
        value={text}
        onChange={(event) => change(event.target.value)}
        size="small"
        fullWidth
        error={error !== null}
        // oxlint-disable-next-line jsx-a11y/no-autofocus -- The user's click opened the coordinates to edit them.
        autoFocus
        inputRef={selectOnOpen}
        slotProps={{
          inputLabel: { shrink: true },
          htmlInput: {
            autoComplete: "off",
            spellCheck: false,
            "aria-describedby": error ? errorId : undefined,
          },
          input: { sx: { fontFamily: "monospace" } },
        }}
      />
    </FieldGroup>
  );
}

/** Selects the coordinates the box opens with, so pasting a region replaces them. */
const selectOnOpen = (input: HTMLInputElement | null) => input?.select();

/** Whether the coordinates are open, narrowing them for `CoordinateFields`. */
export const isOpen = (coordinates: Coordinates): coordinates is Coordinates & { text: string } =>
  coordinates.text !== null;
