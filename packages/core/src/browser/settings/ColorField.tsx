import Box from "@mui/material/Box";
import IconButton from "@mui/material/IconButton";
import InputAdornment from "@mui/material/InputAdornment";
import Popover from "@mui/material/Popover";
import TextField from "@mui/material/TextField";
import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentType,
  type ReactNode,
} from "react";
import { HexColorPicker } from "react-colorful";
import { normalizeHexColor } from "./settingsColor";
import { useDraftController, type DraftCommitResult, type DraftValidation } from "./draftInput";

export type ColorFieldProps = {
  disabled?: boolean;
  label: string;
  /** The current color. Six-digit `#RRGGBB` colors open the picker on that color. */
  value: string;
  /** Called with each accepted `#RRGGBB` color; a failed result's error shows under the field. */
  onCommit: (color: string) => DraftCommitResult;
};

type PickerSession = {
  color: string;
  emittedColor?: string;
  externalColor: string;
};

const ColorFieldContext = createContext<ComponentType<ColorFieldProps> | undefined>(undefined);

export type ColorFieldProviderProps = {
  /** The control every `ColorField` below shows instead, given the field's props. */
  component: ComponentType<ColorFieldProps>;
  children: ReactNode;
};

/**
 * Shows a host's own color control in place of every `ColorField` below it, such as in every
 * track's settings form and the highlight form in an app's side panel.
 */
export function ColorFieldProvider({ component, children }: ColorFieldProviderProps) {
  return <ColorFieldContext value={component}>{children}</ColorFieldContext>;
}

/**
 * A validated hexadecimal field with an accessible visual color picker, or the host's control
 * from `ColorFieldProvider`.
 */
export function ColorField(props: ColorFieldProps) {
  const HostColorField = useContext(ColorFieldContext);
  if (HostColorField)
    return (
      <HostColorField
        {...props}
        // A disabled field commits nothing, whatever the host's control does while disabled.
        onCommit={(color) => (props.disabled ? disabledColorFieldResult : props.onCommit(color))}
      />
    );
  return <ColorFieldSession key={props.disabled ? "disabled" : "enabled"} {...props} />;
}

function ColorFieldSession(props: ColorFieldProps) {
  const [anchorElement, setAnchorElement] = useState<HTMLButtonElement>();
  const [pickerSession, setPickerSession] = useState<PickerSession>();
  const openingControlRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const animationFrameRef = useRef<number | undefined>(undefined);
  const pendingColorRef = useRef<string | undefined>(undefined);
  const shouldRestoreFocusRef = useRef(false);
  // Other CSS colors, such as a highlight's "red", show as typed until a hex color replaces them.
  const externalColor = normalizeHexColor(props.value) ?? props.value;

  const controller = useDraftController<string, string>({
    value: props.value,
    toRaw: (color) => normalizeHexColor(color) ?? color,
    validate: (value): DraftValidation<string> => validateHexColorDraft(value),
    isEqual: colorsAreEqual,
    onCommit: (color) => {
      if (props.disabled) return disabledColorFieldResult;
      return props.onCommit(color);
    },
    debounceMs: false,
  });
  let currentPickerSession = pickerSession;
  if (pickerSession !== undefined && pickerSession.externalColor !== externalColor) {
    currentPickerSession = {
      color: pickerSession.emittedColor === externalColor ? pickerSession.color : externalColor,
      externalColor,
    };
    setPickerSession(currentPickerSession);
  }
  const pickerColor = currentPickerSession?.color ?? externalColor;
  const pickerIsOpen = anchorElement !== undefined && !props.disabled;

  // An unusable draft fails the input's constraint validation, so a surrounding form won't submit
  // a color other than the one the field shows.
  useLayoutEffect(() => {
    inputRef.current?.setCustomValidity(controller.error ?? "");
  }, [controller.error]);

  useEffect(
    () => () => {
      if (animationFrameRef.current !== undefined) {
        cancelAnimationFrame(animationFrameRef.current);
      }
    },
    [],
  );

  useEffect(() => {
    if (pickerIsOpen || !shouldRestoreFocusRef.current) return;
    shouldRestoreFocusRef.current = false;
    if (!props.disabled) openingControlRef.current?.focus();
  }, [pickerIsOpen, props.disabled]);

  const closePicker = () => {
    flushPickerCommit();
    shouldRestoreFocusRef.current = true;
    setPickerSession(undefined);
    setAnchorElement(undefined);
  };

  const openPicker = (element: HTMLButtonElement) => {
    if (props.disabled) return;
    setPickerSession({
      color: externalColor,
      externalColor,
    });
    setAnchorElement(element);
  };

  const commitPickerColor = (nextColor: string) => {
    if (props.disabled) return;
    const hexColor = normalizeHexColor(nextColor);
    if (hexColor === undefined) return;
    const result = controller.submit(hexColor, { retainRejectedDraft: false });
    if (!result.ok) {
      setPickerSession({ color: externalColor, externalColor });
      return;
    }
    setPickerSession((session) => ({
      color: session?.color ?? hexColor,
      emittedColor: hexColor,
      externalColor: session?.externalColor ?? externalColor,
    }));
  };

  const flushPickerCommit = () => {
    if (animationFrameRef.current !== undefined) {
      cancelAnimationFrame(animationFrameRef.current);
      animationFrameRef.current = undefined;
    }
    const color = pendingColorRef.current;
    pendingColorRef.current = undefined;
    if (color !== undefined) commitPickerColor(color);
  };

  const previewPickerColor = (nextColor: string) => {
    if (props.disabled) return;
    const color = normalizeHexColor(nextColor);
    if (color === undefined) return;
    setPickerSession((session) => ({
      color,
      emittedColor: session?.emittedColor,
      externalColor: session?.externalColor ?? externalColor,
    }));
    pendingColorRef.current = color;
    if (animationFrameRef.current !== undefined) return;
    animationFrameRef.current = requestAnimationFrame(() => {
      animationFrameRef.current = undefined;
      const pendingColor = pendingColorRef.current;
      pendingColorRef.current = undefined;
      if (pendingColor !== undefined) commitPickerColor(pendingColor);
    });
  };

  return (
    <>
      <TextField
        disabled={props.disabled}
        error={controller.error !== undefined}
        fullWidth
        helperText={controller.error}
        inputRef={inputRef}
        label={props.label}
        required
        size="small"
        slotProps={{
          // On the input, not the TextField: the picker button sits inside the field, and the draft's
          // Enter handler would otherwise cancel that button's click.
          htmlInput: { inputMode: "text", spellCheck: false, onKeyDown: controller.keyDown },
          input: {
            startAdornment: (
              <InputAdornment position="start">
                <IconButton
                  ref={openingControlRef}
                  aria-label={`Open ${props.label} color picker`}
                  disabled={props.disabled}
                  disableRipple
                  edge="start"
                  size="small"
                  sx={{
                    "&.Mui-focusVisible": {
                      outline: "2px solid",
                      outlineColor: "primary.main",
                      outlineOffset: 1,
                    },
                  }}
                  type="button"
                  onClick={(event) => openPicker(event.currentTarget)}
                >
                  <Box
                    aria-hidden="true"
                    sx={{
                      bgcolor: externalColor,
                      border: 1,
                      borderColor: "divider",
                      borderRadius: 0.5,
                      boxSizing: "border-box",
                      height: 20,
                      width: 20,
                    }}
                  />
                </IconButton>
              </InputAdornment>
            ),
          },
        }}
        value={controller.value}
        onBlur={controller.blur}
        onChange={(event) => controller.change(event.target.value)}
      />
      <Popover
        anchorEl={anchorElement}
        anchorOrigin={{ horizontal: "left", vertical: "bottom" }}
        marginThreshold={8}
        open={pickerIsOpen}
        transformOrigin={{ horizontal: "left", vertical: "top" }}
        slotProps={{
          paper: {
            sx: {
              borderRadius: 2,
              boxSizing: "border-box",
              maxWidth: "calc(100vw - 16px)",
              overflow: "visible",
              p: 0,
              width: "min(17rem, calc(100vw - 16px))",
            },
          },
        }}
        onClose={closePicker}
        onKeyDownCapture={(event) => {
          if (event.key !== "Escape") return;
          event.preventDefault();
          event.stopPropagation();
          closePicker();
        }}
      >
        <Box aria-label={`${props.label} color picker`} role="group">
          <HexColorPicker
            aria-label={`${props.label} visual color controls`}
            color={normalizeHexColor(pickerColor) ?? fallbackPickerColor}
            style={{ width: "100%" }}
            onChange={previewPickerColor}
            onChangeEnd={(color) => {
              pendingColorRef.current = normalizeHexColor(color);
              flushPickerCommit();
            }}
          />
        </Box>
      </Popover>
    </>
  );
}

// Fully saturated and bright, so every picker control changes it, where black ignores the hue.
const fallbackPickerColor = "#FF0000";

const disabledColorFieldResult: DraftCommitResult = {
  ok: false,
  code: "INTERACTION_BLOCKED",
  error: "The color field is disabled.",
};

function colorsAreEqual(left: string, right: string) {
  const normalizedLeft = normalizeHexColor(left);
  const normalizedRight = normalizeHexColor(right);
  if (normalizedLeft === undefined || normalizedRight === undefined) return left === right;
  return normalizedLeft === normalizedRight;
}

function validateHexColorDraft(value: string): DraftValidation<string> {
  const color = normalizeHexColor(value);
  return color === undefined
    ? { ok: false, error: "Enter a six-digit hexadecimal color, for example #1A2B3C." }
    : { ok: true, value: color };
}
