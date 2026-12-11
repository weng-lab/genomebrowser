import Alert from "@mui/material/Alert";
import AddIcon from "@mui/icons-material/Add";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Checkbox from "@mui/material/Checkbox";
import FormControlLabel from "@mui/material/FormControlLabel";
import MenuItem from "@mui/material/MenuItem";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import { createHighlightId, formatDisplayRegion } from "@weng-lab/genomebrowser";
import type { BrowserStoreInstance, Highlight } from "@weng-lab/genomebrowser";
import { useReducer } from "react";
import type { SyntheticEvent } from "react";
import { parseHighlightRegion, resolveHighlightRegion } from "./highlightRegion";

const defaultColor = "#3366cc";

type FormErrors = Partial<Record<"region" | "opacity" | "submit", string>>;

type FormValues = {
  name: string;
  region: string;
  color: string;
  opacity: string;
  highlightType: NonNullable<Highlight["type"]>;
  hidden: boolean;
};
type FormState = FormValues & { errors: FormErrors };
type FormAction =
  | {
      type: "fieldChanged";
      field: Exclude<keyof FormValues, "highlightType" | "hidden">;
      value: string;
    }
  | { type: "typeChanged"; value: NonNullable<Highlight["type"]> }
  | { type: "hiddenChanged"; value: boolean }
  | { type: "validationFailed"; errors: FormErrors }
  | { type: "reset" };

const initialFormState: FormState = {
  name: "",
  region: "",
  color: defaultColor,
  opacity: "20",
  highlightType: "filled",
  hidden: false,
  errors: {},
};

function formReducer(state: FormState, action: FormAction): FormState {
  switch (action.type) {
    case "fieldChanged":
      return {
        ...state,
        [action.field]: action.value,
        errors:
          action.field === "color" ? state.errors : { ...state.errors, [action.field]: undefined },
      };
    case "typeChanged":
      return {
        ...state,
        highlightType: action.value,
        opacity: action.value === "outlined" ? "100" : "20",
      };
    case "hiddenChanged":
      return { ...state, hidden: action.value };
    case "validationFailed":
      return { ...state, errors: action.errors };
    case "reset":
      return initialFormState;
  }
}

export type HighlightFormProps = {
  browserStore: BrowserStoreInstance;
  /** The highlight to edit. Without it, the form adds highlights. */
  initialHighlight?: Highlight;
  /** Called after an edited highlight is saved. */
  onSaved?: () => void;
  /** Adds a Cancel button, which calls it. */
  onCancel?: () => void;
};

/**
 * Adds a highlight, or edits `initialHighlight` in place: its name, region, type, color,
 * opacity, and whether it is hidden. An edit keeps the highlight's ID. `HighlightDialog`
 * uses it for both.
 */
export function HighlightForm({
  browserStore,
  initialHighlight,
  onSaved,
  onCancel,
}: HighlightFormProps) {
  const useBrowserStore = browserStore;
  const assembly = useBrowserStore((state) => state.assembly);
  const currentRegion = useBrowserStore((state) => state.region);
  const highlights = useBrowserStore((state) => state.highlights);
  const addHighlight = useBrowserStore((state) => state.addHighlight);
  const updateHighlight = useBrowserStore((state) => state.updateHighlight);
  const [
    { name, region: regionInput, color, opacity: opacityInput, highlightType, hidden, errors },
    dispatch,
  ] = useReducer(
    formReducer,
    initialHighlight
      ? {
          name: initialHighlight.name ?? initialHighlight.id,
          region: formatDisplayRegion(
            resolveHighlightRegion(initialHighlight, currentRegion.chromosome),
          ),
          color: initialHighlight.color,
          opacity: String(
            (initialHighlight.opacity ?? (initialHighlight.type === "outlined" ? 1 : 0.2)) * 100,
          ),
          highlightType: initialHighlight.type ?? "filled",
          hidden: initialHighlight.hidden === true,
          errors: {},
        }
      : initialFormState,
  );

  function handleUseCurrentRegion() {
    dispatch({ type: "fieldChanged", field: "region", value: formatDisplayRegion(currentRegion) });
  }

  function handleSubmit(event: SyntheticEvent<HTMLFormElement, SubmitEvent>) {
    event.preventDefault();

    const nextErrors: FormErrors = {};
    const regionResult = parseHighlightRegion(regionInput, assembly);
    if (!regionResult.ok) {
      nextErrors.region = regionResult.error;
    }

    const opacity = Number(opacityInput);
    if (!opacityInput.trim() || !Number.isFinite(opacity) || opacity < 0 || opacity > 100) {
      nextErrors.opacity = "Enter a number from 0 to 100.";
    }

    if (!regionResult.ok || Object.keys(nextErrors).length > 0) {
      dispatch({ type: "validationFailed", errors: nextErrors });
      return;
    }

    // A new highlight's ID, and a blank name, are its coordinates, as drawn highlights are named.
    const otherHighlights = highlights.filter(({ id }) => id !== initialHighlight?.id);
    const coordinatesName = createHighlightId(regionResult.region, otherHighlights);
    const { hidden: _hidden, ...kept } = initialHighlight ?? {};
    const nextHighlight: Highlight = {
      // An edit keeps its ID and any fields the form does not show.
      ...kept,
      id: initialHighlight?.id ?? coordinatesName,
      name: name.trim() || coordinatesName,
      region: regionResult.region,
      color,
      opacity: opacity / 100,
      type: highlightType,
      ...(hidden ? { hidden: true } : {}),
    };
    const result = initialHighlight
      ? updateHighlight(initialHighlight.id, nextHighlight)
      : addHighlight(nextHighlight);
    if (!result.ok) {
      dispatch({ type: "validationFailed", errors: { submit: result.error } });
      return;
    }
    if (initialHighlight) {
      onSaved?.();
    } else {
      dispatch({ type: "reset" });
    }
  }

  return (
    <Box component="form" onSubmit={handleSubmit}>
      <Stack spacing={1.25}>
        {errors.submit ? <Alert severity="error">{errors.submit}</Alert> : null}
        <Stack direction={{ xs: "column", sm: "row" }} spacing={1} alignItems="flex-start">
          <TextField
            // oxlint-disable-next-line jsx-a11y/no-autofocus -- Editing starts at the region of the highlight the user chose to edit.
            autoFocus={Boolean(initialHighlight)}
            autoComplete="off"
            error={Boolean(errors.region)}
            fullWidth
            helperText={errors.region}
            label="Region"
            onChange={(event) =>
              dispatch({ type: "fieldChanged", field: "region", value: event.target.value })
            }
            placeholder="chr12:53,372,922-53,423,700"
            required
            size="small"
            value={regionInput}
          />
          <Button
            onClick={handleUseCurrentRegion}
            variant="outlined"
            size="small"
            sx={{ flexShrink: 0, minHeight: 40, whiteSpace: "nowrap" }}
          >
            Use Current Region
          </Button>
        </Stack>
        <TextField
          autoComplete="off"
          fullWidth
          label="Name"
          onChange={(event) =>
            dispatch({ type: "fieldChanged", field: "name", value: event.target.value })
          }
          placeholder="Defaults to the region's coordinates"
          size="small"
          value={name}
        />
        <Stack direction={{ xs: "column", sm: "row" }} spacing={1}>
          <TextField
            select
            fullWidth
            label="Type"
            sx={{ flex: 1 }}
            size="small"
            value={highlightType}
            onChange={(event) => {
              const value = event.target.value;
              if (value === "filled" || value === "outlined") {
                dispatch({ type: "typeChanged", value });
              }
            }}
          >
            <MenuItem value="filled">Filled</MenuItem>
            <MenuItem value="outlined">Outlined</MenuItem>
          </TextField>
          <TextField
            fullWidth
            label="Color"
            onChange={(event) =>
              dispatch({ type: "fieldChanged", field: "color", value: event.target.value })
            }
            size="small"
            slotProps={{ htmlInput: { "aria-label": "Highlight color" } }}
            sx={{
              flex: 1,
              "& input[type='color']": { cursor: "pointer", minHeight: 32, p: 0.5 },
            }}
            type="color"
            value={color}
          />
          <TextField
            error={Boolean(errors.opacity)}
            fullWidth
            helperText={errors.opacity}
            label="Opacity (%)"
            onChange={(event) =>
              dispatch({ type: "fieldChanged", field: "opacity", value: event.target.value })
            }
            required
            size="small"
            slotProps={{ htmlInput: { min: 0, max: 100, step: "any" } }}
            sx={{ flex: 1 }}
            type="number"
            value={opacityInput}
          />
        </Stack>
        <FormControlLabel
          control={
            <Checkbox
              checked={hidden}
              onChange={(event) => dispatch({ type: "hiddenChanged", value: event.target.checked })}
              size="small"
            />
          }
          label="Hidden"
          sx={{ alignSelf: "flex-start" }}
        />
        <Stack direction={{ xs: "column", sm: "row" }} justifyContent="center" spacing={0.75}>
          {onCancel ? <Button onClick={onCancel}>Cancel</Button> : null}
          {!initialHighlight ? (
            <Button onClick={() => dispatch({ type: "reset" })}>Clear</Button>
          ) : null}
          <Button
            startIcon={initialHighlight ? undefined : <AddIcon />}
            type="submit"
            variant="contained"
          >
            {initialHighlight ? "Save changes" : "Add Highlight"}
          </Button>
        </Stack>
      </Stack>
    </Box>
  );
}
