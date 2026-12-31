import type { DraftValidation } from "@weng-lab/genomebrowser";

const completeNumberPattern = /^[+-]?(?:\d+|\d+\.\d+|\.\d+)(?:[eE][+-]?\d+)?$/;

export function parseFiniteNumber(value: string): DraftValidation<number> {
  const trimmedValue = value.trim();
  if (trimmedValue === "") return { ok: false, error: "Enter a number." };
  if (!completeNumberPattern.test(trimmedValue)) {
    return { ok: false, error: "Enter a complete number." };
  }

  const parsedValue = Number(trimmedValue);
  if (!Number.isFinite(parsedValue)) {
    return { ok: false, error: "Enter a finite number." };
  }
  return { ok: true, value: parsedValue };
}
