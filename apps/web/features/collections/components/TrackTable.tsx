"use client";

import Add from "@mui/icons-material/Add";
import ArrowDropDown from "@mui/icons-material/ArrowDropDown";
import ArrowDropDownCircleOutlined from "@mui/icons-material/ArrowDropDownCircleOutlined";
import CheckBoxOutlined from "@mui/icons-material/CheckBoxOutlined";
import CheckCircle from "@mui/icons-material/CheckCircle";
import CheckCircleOutline from "@mui/icons-material/CheckCircleOutline";
import DeleteOutline from "@mui/icons-material/DeleteOutline";
import DriveFileRenameOutline from "@mui/icons-material/DriveFileRenameOutline";
import EditNote from "@mui/icons-material/EditNote";
import EditOutlined from "@mui/icons-material/EditOutlined";
import HeightIcon from "@mui/icons-material/Height";
import ErrorOutline from "@mui/icons-material/ErrorOutline";
import KeyboardArrowDown from "@mui/icons-material/KeyboardArrowDown";
import KeyboardArrowRight from "@mui/icons-material/KeyboardArrowRight";
import LinkIcon from "@mui/icons-material/Link";
import Numbers from "@mui/icons-material/Numbers";
import PaletteOutlined from "@mui/icons-material/PaletteOutlined";
import Title from "@mui/icons-material/Title";
import VisibilityOutlined from "@mui/icons-material/VisibilityOutlined";
import Box from "@mui/material/Box";
import ButtonBase from "@mui/material/ButtonBase";
import CircularProgress from "@mui/material/CircularProgress";
import ListItemIcon from "@mui/material/ListItemIcon";
import ListItemText from "@mui/material/ListItemText";
import MenuItem from "@mui/material/MenuItem";
import Popover from "@mui/material/Popover";
import type { SvgIconProps } from "@mui/material/SvgIcon";
import { alpha } from "@mui/material/styles";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import {
  DataGridPremium,
  GridColumnMenu,
  GridEditInputCell,
  GridEditSingleSelectCell,
  gridDimensionsSelector,
  useGridApiContext,
  useGridApiRef,
  useGridSelector,
  type GridColDef,
  type GridColumnMenuItemProps,
  type GridColumnMenuProps,
  type GridEditSingleSelectCellProps,
  type GridRenderCellParams,
  type GridRowSelectionModel,
} from "@mui/x-data-grid-premium";
import type { TrackMetadata } from "@weng-lab/genomebrowser";
import { useMemo, useState, type FormEvent, type ReactNode } from "react";
import { swatchColors } from "../../../shared/ui/color";
import { ActionMenu, MenuAction } from "../../../shared/ui/ActionMenu";
import { Button } from "../../../shared/ui/Button";
import { ColorDot } from "../../../shared/ui/ColorDot";
import { IconButton } from "../../../shared/ui/IconButton";
import { SelectField } from "../../../shared/ui/SelectField";
import { SwatchPicker } from "../../../shared/ui/SwatchPicker";
import { TextField } from "../../../shared/ui/TextField";
import {
  methylCChannelLabels,
  methylCChannelSchema,
  urlTrackTypeLabels,
  urlTrackTypeSchema,
  type MethylCChannel,
  type UrlTrackType,
} from "../../browser/urlTrackTypes";
import {
  fieldNameProblem,
  type FieldKind,
  type RowEdit,
  type RowStatus,
  type TableField,
} from "../uploadRows";
import { useFilteredKinds } from "../useFilteredKinds";
import { metadataColumn } from "../views";

/** A track as the table shows it, whichever page it's on. */
export type TrackTableRow = {
  id: string;
  title: string;
  /** Undefined until it's known, such as for a URL without a telling extension. */
  type: UrlTrackType | undefined;
  display: string | undefined;
  /** The displays its type has, default first. */
  displays: readonly string[];
  /** Undefined for a type that draws in colors of its own, such as methylC. */
  color: string | undefined;
  /** MethylC's color for each channel; undefined for other types. */
  colors: Readonly<Record<MethylCChannel, string>> | undefined;
  /** In pixels; undefined while the type isn't known, or for a type that sizes itself, as BAM. */
  height: number | undefined;
  /** The least height the type takes, in pixels. */
  leastHeight: number | undefined;
  metadata: TrackMetadata;
  /** Its main file's URL, or how many files it reads. */
  source: string;
  status: RowStatus;
};

type TrackTableProps = {
  rows: readonly TrackTableRow[];
  /** The metadata fields, in column order, including any added that no track has a value for yet. */
  fields: readonly TableField[];
  onEdit: (ids: readonly string[], edit: RowEdit) => void;
  onRemove: (ids: readonly string[]) => void;
  /** Adds a field as a column, or returns why it can't be added. */
  onAddField: (name: string, kind: FieldKind) => string | undefined;
  /** Renames a field on every track, or returns why it can't be. */
  onRenameField: (from: string, to: string) => string | undefined;
  /** Removes a field from every track. */
  onRemoveField: (name: string) => void;
  /** What a row's panel shows below it: every setting of its track. */
  renderDetails: (id: string) => ReactNode;
  /** Whether nothing can change, such as while the tracks are added. */
  disabled?: boolean;
};

/** A metadata field's column, named apart from the table's own columns. */
const fieldColumn = (name: string) => `metadata:${name}`;
const columnField = (column: string) =>
  column.startsWith("metadata:") ? column.slice("metadata:".length) : undefined;

/** Short words for why a row needs attention, by failure code. The row's panel says more. */
const statusLabels: Record<string, string> = {
  INVALID_URL: "Invalid URL",
  MISSING_URL: "Missing file",
  INVALID_FILES: "Wrong files",
  UNKNOWN_TYPE: "Choose a type",
  UNSUPPORTED_FORMAT: "Text format",
  LIBRARY_TRACK: "In the Library",
  UNREACHABLE: "Can't reach",
  NO_RANGE_SUPPORT: "No byte ranges",
  UNREADABLE: "Can't read",
  INVALID_COLOR: "Invalid color",
  INVALID_HEIGHT: "Too short",
  METADATA_TOO_LARGE: "Too much metadata",
  INVALID_METADATA: "Check fields",
};

/** A row's status as the Status column shows it, with the reason as its tooltip. */
function StatusCell({ status }: { status: RowStatus }) {
  if (status.kind === "checking")
    return (
      <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
        <CircularProgress size={14} aria-hidden />
        <span>Checking…</span>
      </Box>
    );
  if (status.kind === "ready")
    return (
      <Box sx={{ display: "flex", alignItems: "center", gap: 1, color: "success.main" }}>
        <CheckCircle fontSize="small" aria-hidden />
        <Typography variant="inherit" color="text.primary">
          Ready
        </Typography>
      </Box>
    );
  return (
    <Tooltip title={status.message}>
      <Box
        sx={{ display: "flex", alignItems: "center", gap: 1, color: "error.main", minWidth: 0 }}
        aria-label={`${statusLabels[status.code] ?? "Error"}: ${status.message}`}
      >
        <ErrorOutline fontSize="small" aria-hidden />
        <Typography variant="inherit" noWrap>
          {statusLabels[status.code] ?? "Error"}
        </Typography>
      </Box>
    </Tooltip>
  );
}

type ColorChoice = { ids: readonly string[]; anchor: HTMLElement; color: string };

/**
 * The color swatches, any color, for the rows chosen. Choosing one closes it, while arrow keys try
 * each color in turn and leave it open.
 */
function ColorPopover({
  choice,
  onPick,
  onClose,
}: {
  choice: ColorChoice | undefined;
  onPick: (color: string) => void;
  onClose: () => void;
}) {
  return (
    <Popover
      open={choice !== undefined}
      anchorEl={choice?.anchor}
      onClose={onClose}
      anchorOrigin={{ vertical: "bottom", horizontal: "left" }}
    >
      <Box sx={{ p: 1.5, width: 240, display: "flex", flexDirection: "column", gap: 1 }}>
        <Typography variant="caption" color="text.secondary">
          Color
        </Typography>
        <SwatchPicker
          label={choice && choice.ids.length > 1 ? `Color of ${choice.ids.length} tracks` : "Color"}
          colors={swatchColors}
          value={choice?.color ?? null}
          // oxlint-disable-next-line jsx-a11y/no-autofocus -- The popover opens to pick a color.
          autoFocus
          allowCustom
          align="start"
          onChange={(color) => {
            if (color !== null) onPick(color);
          }}
          onDone={onClose}
        />
      </Box>
    </Popover>
  );
}

type ChannelChoice = { id: string; anchor: HTMLElement };

/** A methylC track's colors, a row of swatches per channel, which stays open to set several. */
function ChannelColorsPopover({
  anchor,
  colors,
  onPick,
  onClose,
}: {
  anchor: HTMLElement | undefined;
  colors: Readonly<Record<MethylCChannel, string>> | undefined;
  onPick: (channel: MethylCChannel, color: string) => void;
  onClose: () => void;
}) {
  return (
    <Popover
      open={anchor !== undefined && colors !== undefined}
      anchorEl={anchor}
      onClose={onClose}
      anchorOrigin={{ vertical: "bottom", horizontal: "left" }}
    >
      <Box sx={{ p: 1.5, width: 260, display: "flex", flexDirection: "column", gap: 1.25 }}>
        <Typography variant="subtitle2">Channel colors</Typography>
        {colors &&
          methylCChannelSchema.options.map((channel, index) => (
            <Box key={channel} sx={{ display: "flex", flexDirection: "column", gap: 0.5 }}>
              <Typography variant="caption" color="text.secondary">
                {methylCChannelLabels[channel]}
              </Typography>
              <SwatchPicker
                label={`${methylCChannelLabels[channel]} color`}
                customLabel={`Custom ${methylCChannelLabels[channel]} color`}
                colors={swatchColors}
                value={colors[channel]}
                // oxlint-disable-next-line jsx-a11y/no-autofocus -- The popover opens to pick colors.
                autoFocus={index === 0}
                allowCustom
                align="start"
                onChange={(color) => {
                  if (color !== null) onPick(channel, color);
                }}
              />
            </Box>
          ))}
      </Box>
    </Popover>
  );
}

/** A form in a popover: a field's name, and with `kinds`, how its values are read. */
function FieldPopover({
  anchor,
  title,
  initialName,
  kinds,
  confirmLabel,
  onConfirm,
  onClose,
}: {
  anchor: HTMLElement | undefined;
  title: string;
  initialName?: string;
  kinds?: boolean;
  confirmLabel: string;
  /** Returns why the field can't be saved, or undefined once it is. */
  onConfirm: (name: string, kind: FieldKind) => string | undefined;
  onClose: () => void;
}) {
  return (
    <Popover
      open={anchor !== undefined}
      anchorEl={anchor}
      onClose={onClose}
      anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
      transformOrigin={{ vertical: "top", horizontal: "right" }}
    >
      {anchor && (
        <FieldForm
          title={title}
          initialName={initialName}
          kinds={kinds}
          confirmLabel={confirmLabel}
          onConfirm={onConfirm}
          onClose={onClose}
        />
      )}
    </Popover>
  );
}

const kindOptions: { value: FieldKind; label: string }[] = [
  { value: "text", label: "Text" },
  { value: "number", label: "Number" },
  { value: "boolean", label: "True or false" },
];

function FieldForm({
  title,
  initialName = "",
  kinds = false,
  confirmLabel,
  onConfirm,
  onClose,
}: {
  title: string;
  initialName?: string;
  kinds?: boolean;
  confirmLabel: string;
  onConfirm: (name: string, kind: FieldKind) => string | undefined;
  onClose: () => void;
}) {
  const [name, setName] = useState(initialName);
  const [kind, setKind] = useState<FieldKind>("text");
  const [problem, setProblem] = useState<string>();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    // The form sits in a portal, but React would still pass its submit to the dialog's form.
    event.stopPropagation();
    const refused = onConfirm(name.trim(), kind);
    if (refused) setProblem(refused);
    else onClose();
  };
  return (
    <Box
      component="form"
      aria-label={title}
      onSubmit={submit}
      sx={{ p: 2, width: 280, display: "flex", flexDirection: "column", gap: 1.5 }}
    >
      <Typography variant="subtitle2">{title}</Typography>
      <TextField
        // oxlint-disable-next-line jsx-a11y/no-autofocus -- The popover opens to name the field.
        autoFocus
        size="small"
        label="Field name"
        value={name}
        error={problem !== undefined}
        helperText={problem}
        onChange={(event) => {
          setName(event.target.value);
          setProblem(undefined);
        }}
      />
      {kinds && (
        <SelectField<FieldKind>
          label="Values"
          value={kind}
          options={kindOptions}
          onChange={setKind}
        />
      )}
      <Box sx={{ display: "flex", justifyContent: "flex-end", gap: 1 }}>
        <Button variant="neutral" size="small" onClick={onClose}>
          Cancel
        </Button>
        <Button variant="primary" size="small" type="submit">
          {confirmLabel}
        </Button>
      </Box>
    </Box>
  );
}

/**
 * A metadata value typed or pasted into a cell, read for its field's kind: numbers, true or
 * false, or text. Undefined, for an empty cell or a value its kind can't read, removes the field.
 */
function cellValue(value: unknown, kind: FieldKind): TrackMetadata[string] | undefined {
  const text =
    typeof value === "string"
      ? value.trim()
      : typeof value === "number" || typeof value === "boolean"
        ? String(value)
        : "";
  if (text === "") return undefined;
  if (kind === "boolean") return typeof value === "boolean" ? value : text.toLowerCase() === "true";
  if (kind === "number") {
    const number = typeof value === "number" ? value : Number(text);
    return Number.isFinite(number) ? number : undefined;
  }
  return text;
}

/**
 * A number pasted into a cell, or null, which empties it, for an empty one. Text that isn't a
 * number leaves the cell as it is.
 */
function pastedNumber(value: string) {
  const text = value.trim();
  if (text === "") return null;
  const number = Number(text);
  return Number.isFinite(number) ? number : undefined;
}

/**
 * What a cell edit, or a paste, changed on a row, as an edit of its track. A metadata cell left
 * empty removes its field, whatever its kind. A field not edited stays as it is, even with a value
 * its column's kind can't read, as a row's panel can give it.
 */
function cellEdit(next: TrackTableRow, previous: TrackTableRow, fields: readonly TableField[]) {
  const edit: RowEdit = {};
  if (next.title !== previous.title) edit.title = typeof next.title === "string" ? next.title : "";
  if (next.type !== previous.type) edit.type = next.type ?? undefined;
  if (next.display !== previous.display && typeof next.display === "string")
    edit.display = next.display;
  if (next.height !== previous.height) {
    const height = cellValue(next.height, "number");
    edit.height = typeof height === "number" ? height : undefined;
  }
  for (const { name, kind } of fields) {
    if (Object.is(next.metadata[name], previous.metadata[name])) continue;
    const value = cellValue(next.metadata[name], kind);
    if (Object.is(value, previous.metadata[name] ?? undefined)) continue;
    edit.metadata = { ...edit.metadata, [name]: value };
  }
  return edit;
}

/** The selected rows' bar, above the table in place of its summary: what to do with them all. */
function BulkBar({
  ids,
  rows,
  fields,
  disabled,
  onEdit,
  onAddField,
  onRemove,
  onClear,
}: {
  ids: readonly string[];
  rows: readonly TrackTableRow[];
  fields: readonly TableField[];
  disabled: boolean;
  onEdit: (ids: readonly string[], edit: RowEdit) => void;
  onAddField: (name: string, kind: FieldKind) => string | undefined;
  onRemove: (ids: readonly string[]) => void;
  onClear: () => void;
}) {
  const [color, setColor] = useState<ColorChoice>();
  const [setting, setSetting] = useState<HTMLElement>();
  const selected = new Set(ids);
  const chosen = rows.filter(({ id }) => selected.has(id));
  // Each display some chosen track has; a track whose type lacks one keeps its own.
  const displays = [...new Set(chosen.flatMap(({ displays }) => displays))];
  return (
    <Box
      sx={(theme) => ({
        display: "flex",
        alignItems: "center",
        gap: 0.5,
        px: 1.5,
        height: 1,
        width: 1,
        minWidth: 0,
        borderRadius: 1,
        bgcolor: alpha(theme.palette.primary.main, 0.08),
      })}
    >
      <Typography variant="body2" sx={{ fontWeight: 600, whiteSpace: "nowrap", mr: 1 }}>
        {ids.length} selected
      </Typography>
      <Button
        size="small"
        variant="neutral"
        startIcon={<PaletteOutlined />}
        endIcon={<ArrowDropDown />}
        disabled={disabled || chosen.every(({ color }) => color === undefined)}
        onClick={(event) =>
          setColor({
            ids,
            anchor: event.currentTarget,
            color: chosen.find(({ color }) => color)?.color ?? "",
          })
        }
      >
        Color
      </Button>
      <ActionMenu
        label="Display of the selected tracks"
        trigger={({ open, controls, onClick }) => (
          <Button
            size="small"
            variant="neutral"
            startIcon={<VisibilityOutlined />}
            endIcon={<ArrowDropDown />}
            aria-haspopup="menu"
            aria-expanded={open}
            aria-controls={controls}
            disabled={disabled || displays.length === 0}
            onClick={onClick}
          >
            Display
          </Button>
        )}
      >
        {displays.map((display) => (
          <MenuAction
            key={display}
            label={display}
            onClick={() =>
              onEdit(
                chosen.filter((row) => row.displays.includes(display)).map(({ id }) => id),
                { display },
              )
            }
          />
        ))}
      </ActionMenu>
      <HeightAction rows={chosen} disabled={disabled} onEdit={onEdit} />
      <Button
        size="small"
        variant="neutral"
        startIcon={<EditNote />}
        endIcon={<ArrowDropDown />}
        disabled={disabled}
        onClick={(event) => setSetting(event.currentTarget)}
      >
        Set field
      </Button>
      <Box sx={{ flexGrow: 1 }} />
      <Button
        size="small"
        variant="danger-ghost"
        startIcon={<DeleteOutline />}
        disabled={disabled}
        onClick={() => onRemove(ids)}
      >
        Remove {ids.length === 1 ? "track" : "tracks"}
      </Button>
      <Button size="small" variant="ghost" onClick={onClear}>
        Clear selection
      </Button>
      <ColorPopover
        choice={color}
        onPick={(picked) => {
          onEdit(ids, { color: picked });
          setColor((current) => current && { ...current, color: picked });
        }}
        onClose={() => setColor(undefined)}
      />
      <Popover
        open={setting !== undefined}
        anchorEl={setting}
        onClose={() => setSetting(undefined)}
        anchorOrigin={{ vertical: "bottom", horizontal: "left" }}
      >
        {setting && (
          <SetFieldForm
            count={ids.length}
            fields={fields}
            onApply={(name, kind, value) => {
              if (!fields.some((field) => field.name === name)) onAddField(name, kind);
              onEdit(ids, { metadata: { [name]: value } });
              setSetting(undefined);
            }}
            onClose={() => setSetting(undefined)}
          />
        )}
      </Popover>
    </Box>
  );
}

/** The bulk bar's Height, for the chosen tracks whose types take one; BAM sizes itself. */
function HeightAction({
  rows,
  disabled,
  onEdit,
}: {
  rows: readonly TrackTableRow[];
  disabled: boolean;
  onEdit: (ids: readonly string[], edit: RowEdit) => void;
}) {
  const [anchor, setAnchor] = useState<HTMLElement>();
  const sized = rows.filter(({ height }) => height !== undefined);
  return (
    <>
      <Button
        size="small"
        variant="neutral"
        startIcon={<HeightIcon />}
        endIcon={<ArrowDropDown />}
        disabled={disabled || sized.length === 0}
        onClick={(event) => setAnchor(event.currentTarget)}
      >
        Height
      </Button>
      <Popover
        open={anchor !== undefined}
        anchorEl={anchor}
        onClose={() => setAnchor(undefined)}
        anchorOrigin={{ vertical: "bottom", horizontal: "left" }}
      >
        {anchor && (
          <HeightForm
            rows={sized}
            of={rows.length}
            onApply={(height) => {
              onEdit(
                sized.map(({ id }) => id),
                { height },
              );
              setAnchor(undefined);
            }}
            onClose={() => setAnchor(undefined)}
          />
        )}
      </Popover>
    </>
  );
}

/**
 * One height for the tracks, at least the most any of their types needs, or empty to give each
 * its type's height again. Starts from their height when they share one.
 */
function HeightForm({
  rows,
  of,
  onApply,
  onClose,
}: {
  rows: readonly TrackTableRow[];
  /** How many tracks are chosen, counting those whose types take no height. */
  of: number;
  onApply: (height: number | undefined) => void;
  onClose: () => void;
}) {
  const shared = new Set(rows.map(({ height }) => height)).size === 1 ? rows[0].height : undefined;
  const [text, setText] = useState(shared === undefined ? "" : String(shared));
  const [problem, setProblem] = useState<string>();
  const least = Math.max(...rows.map(({ leastHeight }) => leastHeight ?? 1));
  const title = `Height of ${rows.length === of ? "" : `${rows.length} of `}${of} ${of === 1 ? "track" : "tracks"}`;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    event.stopPropagation();
    if (text.trim() === "") {
      onApply(undefined);
      return;
    }
    const height = Number(text);
    if (Number.isFinite(height) && height >= least) onApply(height);
    else setProblem(`Enter at least ${least} pixels.`);
  };
  return (
    <Box
      component="form"
      aria-label={title}
      // Says why a height is too short itself, rather than in the browser's bubble.
      noValidate
      onSubmit={submit}
      sx={{ p: 2, width: 280, display: "flex", flexDirection: "column", gap: 1.5 }}
    >
      <Typography variant="subtitle2">{title}</Typography>
      <TextField
        // oxlint-disable-next-line jsx-a11y/no-autofocus -- The popover opens to enter a height.
        autoFocus
        size="small"
        type="number"
        label="Height in pixels"
        placeholder="Each type's own"
        value={text}
        error={problem !== undefined}
        helperText={
          problem ??
          (rows.length === of
            ? undefined
            : "Tracks that take no height, such as BAM, are left out.")
        }
        onChange={(event) => {
          setText(event.target.value);
          setProblem(undefined);
        }}
        slotProps={{ inputLabel: { shrink: true }, htmlInput: { min: least } }}
      />
      <Box sx={{ display: "flex", justifyContent: "flex-end", gap: 1 }}>
        <Button variant="neutral" size="small" onClick={onClose}>
          Cancel
        </Button>
        <Button variant="primary" size="small" type="submit">
          Apply
        </Button>
      </Box>
    </Box>
  );
}

// The Field menu's choices: each field's column, by name, or a new field.
const newField = "new";
const fieldChoice = (name: string) => `field:${name}`;

/**
 * Sets one field on the chosen tracks, or clears it: a field the table has, chosen from its
 * columns, or a new one, named here and read as the kind chosen.
 */
function SetFieldForm({
  count,
  fields,
  onApply,
  onClose,
}: {
  count: number;
  fields: readonly TableField[];
  onApply: (name: string, kind: FieldKind, value: TrackMetadata[string] | undefined) => void;
  onClose: () => void;
}) {
  const [choice, setChoice] = useState(fields[0] ? fieldChoice(fields[0].name) : newField);
  const [newName, setNewName] = useState("");
  const [newKind, setNewKind] = useState<FieldKind>("text");
  const [text, setText] = useState("");
  const [problem, setProblem] = useState<{ on: "name" | "value"; message: string }>();
  const field = fields.find(({ name }) => fieldChoice(name) === choice);
  const kind = field?.kind ?? newKind;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    event.stopPropagation();
    const refused = field ? undefined : fieldNameProblem(newName, fields);
    if (refused) {
      setProblem({ on: "name", message: refused });
      return;
    }
    const name = field?.name ?? newName.trim();
    if (kind === "number" && text.trim() !== "" && !Number.isFinite(Number(text))) {
      setProblem({ on: "value", message: `${name} holds numbers.` });
      return;
    }
    onApply(name, kind, cellValue(text, kind));
  };
  return (
    <Box
      component="form"
      aria-label={`Set a field on ${count} ${count === 1 ? "track" : "tracks"}`}
      onSubmit={submit}
      sx={{ p: 2, width: 300, display: "flex", flexDirection: "column", gap: 1.5 }}
    >
      <Typography variant="subtitle2">
        Set a field on {count} {count === 1 ? "track" : "tracks"}
      </Typography>
      <SelectField
        label="Field"
        value={choice}
        options={[
          ...fields.map(({ name }) => ({ value: fieldChoice(name), label: name })),
          {
            value: newField,
            label: "New field…",
            icon: <Add fontSize="small" />,
            divider: fields.length > 0,
          },
        ]}
        onChange={(value) => {
          setChoice(value);
          setText("");
          setProblem(undefined);
        }}
      />
      {!field && (
        <>
          <TextField
            size="small"
            label="Field name"
            value={newName}
            error={problem?.on === "name"}
            helperText={problem?.on === "name" ? problem.message : undefined}
            onChange={(event) => {
              setNewName(event.target.value);
              setProblem(undefined);
            }}
          />
          <SelectField<FieldKind>
            label="Values"
            value={newKind}
            options={kindOptions}
            onChange={(value) => {
              setNewKind(value);
              setText("");
            }}
          />
        </>
      )}
      {kind === "boolean" ? (
        <SelectField
          label="Value"
          value={text === "true" ? "true" : text === "false" ? "false" : ""}
          emptyOption="Clear the field"
          native
          options={[
            { value: "true", label: "True" },
            { value: "false", label: "False" },
          ]}
          onChange={setText}
        />
      ) : (
        <TextField
          size="small"
          label="Value"
          placeholder="Empty clears the field"
          value={text}
          error={problem?.on === "value"}
          helperText={problem?.on === "value" ? problem.message : undefined}
          onChange={(event) => {
            setText(event.target.value);
            setProblem(undefined);
          }}
          slotProps={{ inputLabel: { shrink: true } }}
        />
      )}
      <Box sx={{ display: "flex", justifyContent: "flex-end", gap: 1 }}>
        <Button variant="neutral" size="small" onClick={onClose}>
          Cancel
        </Button>
        <Button variant="primary" size="small" type="submit">
          Apply
        </Button>
      </Box>
    </Box>
  );
}

type FieldMenuCallbacks = {
  onRename: (name: string, field: string) => void;
  onRemove: (name: string) => void;
};
type FieldMenuItemProps = GridColumnMenuItemProps & FieldMenuCallbacks;

/** A metadata column's own menu items: rename the field, or remove it from every track. */
function FieldMenuItems({ colDef, onClick, onRename, onRemove }: FieldMenuItemProps) {
  const name = columnField(colDef.field);
  if (name === undefined) return null;
  return (
    <>
      <MenuItem
        onClick={(event) => {
          onClick(event);
          onRename(name, colDef.field);
        }}
      >
        <ListItemIcon>
          <DriveFileRenameOutline fontSize="small" />
        </ListItemIcon>
        <ListItemText>Rename field</ListItemText>
      </MenuItem>
      <MenuItem
        onClick={(event) => {
          onClick(event);
          onRemove(name);
        }}
      >
        <ListItemIcon>
          <DeleteOutline fontSize="small" />
        </ListItemIcon>
        <ListItemText>Remove field</ListItemText>
      </MenuItem>
    </>
  );
}

// The grid passes the callbacks from `slotProps.columnMenu`.
function TableColumnMenu(props: GridColumnMenuProps & Partial<FieldMenuCallbacks>) {
  const { onRename = () => {}, onRemove = () => {}, ...menu } = props;
  return (
    <GridColumnMenu
      {...menu}
      slots={{ columnMenuUserItem: FieldMenuItems }}
      slotProps={{ columnMenuUserItem: { displayOrder: 15, onRename, onRemove } }}
    />
  );
}

/**
 * A row's panel, as wide as the table shows, beside the pinned column, and held in view while the
 * columns scroll sideways, as MUI's detail panels otherwise span every column.
 */
function DetailPanel({ children }: { children: ReactNode }) {
  const apiRef = useGridApiContext();
  const { viewportInnerSize, rightPinnedWidth } = useGridSelector(apiRef, gridDimensionsSelector);
  return (
    <Box sx={{ position: "sticky", left: 0, width: viewportInnerSize.width - rightPinnedWidth }}>
      {children}
    </Box>
  );
}

type CellParams = GridRenderCellParams<TrackTableRow>;

// A row's panel opens from a chevron, set apart from the + that adds a field. The grid sizes it.
type ToggleIconProps = { fontSize?: SvgIconProps["fontSize"]; className?: string };
const ExpandIcon = ({ fontSize, className }: ToggleIconProps) => (
  <KeyboardArrowRight fontSize={fontSize} className={className} />
);
const CollapseIcon = ({ fontSize, className }: ToggleIconProps) => (
  <KeyboardArrowDown fontSize={fontSize} className={className} />
);

/** A column's header: an icon for what the column holds, then its name. */
function HeaderLabel({ icon: Icon, label }: { icon: typeof Title; label: string }) {
  return (
    <Box sx={{ display: "flex", alignItems: "center", gap: 0.75, minWidth: 0 }}>
      <Icon aria-hidden sx={{ fontSize: 16, color: "text.secondary" }} />
      <Typography variant="inherit" noWrap sx={{ fontWeight: 500 }}>
        {label}
      </Typography>
    </Box>
  );
}

const headerLabel = (icon: typeof Title, label: string) => () => (
  <HeaderLabel icon={icon} label={label} />
);

/**
 * A cell that edits in place: its value, and while the pointer is over the cell or it has focus,
 * a pencil that starts editing it, as a double click or Enter does.
 */
function EditableCell({ params, children }: { params: CellParams; children?: ReactNode }) {
  const apiRef = useGridApiContext();
  const { id, field, colDef, row, formattedValue, isEditable, cellMode } = params;
  const text =
    typeof formattedValue === "string" || typeof formattedValue === "number" ? formattedValue : "";
  return (
    <Box sx={{ display: "flex", alignItems: "center", gap: 0.5, width: 1, minWidth: 0 }}>
      <Box
        sx={{
          flexGrow: 1,
          minWidth: 0,
          overflow: "hidden",
          textOverflow: "ellipsis",
          whiteSpace: "nowrap",
        }}
      >
        {children === undefined ? text : children}
      </Box>
      {isEditable && cellMode === "view" && (
        <IconButton
          className="track-table-edit"
          size="small"
          // For the pointer only: the grid's keys reach the cell, and Enter edits it, so the
          // pencil stays out of the tab order and out of what a screen reader says of each cell.
          tabIndex={-1}
          aria-hidden
          label={`Edit ${colDef.headerName ?? field} of ${row.title}`}
          onClick={() => apiRef.current.startCellEditMode({ id, field })}
        >
          <EditOutlined sx={{ fontSize: 16 }} />
        </IconButton>
      )}
    </Box>
  );
}

// A dropdown cell's outlined box, which its list opens from: at rest, and while it's open.
const selectBoxSx = { height: 28, borderRadius: 1, font: "inherit" } as const;

/** A cell chosen from a list: its value in a dropdown's outline, whose click opens the list. */
function SelectCell({
  params,
  label,
  color,
}: {
  params: CellParams;
  label: string;
  color?: string;
}) {
  const apiRef = useGridApiContext();
  const { id, field, isEditable } = params;
  if (!isEditable)
    return (
      <Typography variant="inherit" noWrap color={color}>
        {label}
      </Typography>
    );
  return (
    <ButtonBase
      // The grid's keys reach the cell, and Enter edits it.
      tabIndex={-1}
      aria-haspopup="listbox"
      onClick={() => apiRef.current.startCellEditMode({ id, field })}
      sx={{
        ...selectBoxSx,
        maxWidth: 1,
        pl: 1,
        pr: 0.25,
        gap: 0.25,
        border: 1,
        borderColor: "divider",
        "&:hover": { borderColor: "text.secondary" },
      }}
    >
      <Typography variant="inherit" noWrap color={color}>
        {label}
      </Typography>
      <ArrowDropDown fontSize="small" sx={{ color: "action.active" }} />
    </ButtonBase>
  );
}

/**
 * The grid's dropdown editor, drawn as the cell's box at rest so its list opens from that box,
 * which saves a choice once it's made, not once the cell is left.
 */
function SelectEditCell(props: GridEditSingleSelectCellProps) {
  const apiRef = useGridApiContext();
  const { id, field } = props;
  return (
    <GridEditSingleSelectCell
      {...props}
      fullWidth={false}
      material={{
        sx: {
          ...selectBoxSx,
          "& .MuiSelect-select": { py: 0, pl: 1, pr: "22px !important", minHeight: 0 },
          "& .MuiSelect-icon": { right: 2, fontSize: 20, color: "action.active" },
          "& .MuiOutlinedInput-notchedOutline, &.Mui-focused .MuiOutlinedInput-notchedOutline": {
            borderWidth: 1,
            borderColor: "text.secondary",
          },
        },
      }}
      onValueChange={() => {
        // The grid sets the value chosen once this returns, then the cell can stop editing.
        setTimeout(() => {
          if (apiRef.current.getCellMode(id, field) === "edit")
            apiRef.current.stopCellEditMode({ id, field });
        });
      }}
    />
  );
}

/** The header icon for a metadata field, by how its values are read. */
const fieldIcons: Record<ColumnKind, typeof Title> = {
  text: Title,
  number: Numbers,
  boolean: CheckBoxOutlined,
  category: ArrowDropDownCircleOutlined,
};

/** How a field's column reads its values: as its kind, or as a category, text listed to filter by. */
type ColumnKind = FieldKind | "category";

type ColumnOptions = {
  rows: readonly TrackTableRow[];
  fields: readonly TableField[];
  /** The kinds filtered columns keep, by column. */
  kept: ReadonlyMap<string, ColumnKind>;
  disabled: boolean;
  onRemove: (ids: readonly string[]) => void;
  /** Opens the color swatches for a row, from its cell. */
  setColor: (choice: ColorChoice) => void;
  /** Opens a methylC row's channel colors, from its cell. */
  setChannels: (choice: ChannelChoice) => void;
  /** Opens the form that adds a field, from the last column's header. */
  setAdding: (anchor: HTMLElement) => void;
};

/**
 * A metadata field's column, read as its kind: a category's lists its values to filter by. `kept`
 * is whether text is a category while the column is filtered, whatever its values.
 */
function fieldColumnDef(
  { name, kind }: TableField,
  rows: readonly TrackTableRow[],
  kept: ColumnKind | undefined,
  disabled: boolean,
): GridColDef<TrackTableRow> {
  const values =
    kind === "text"
      ? metadataColumn(
          name,
          rows.flatMap(({ metadata }) => {
            const value = metadata[name];
            return value === undefined || value === null ? [] : [value];
          }),
          kept === "category" || kept === "text" ? kept : undefined,
        ).values
      : undefined;
  const column: GridColDef<TrackTableRow> = {
    field: fieldColumn(name),
    headerName: name,
    flex: 1,
    minWidth: 130,
    editable: !disabled,
    display: "flex",
    valueGetter: (_, row) => row.metadata[name] ?? undefined,
    // Into the row's metadata, as the table shows it until the edit comes back in its rows.
    valueSetter: (value, row) => ({
      ...row,
      metadata: { ...row.metadata, [name]: value as TrackMetadata[string] },
    }),
    renderHeader: headerLabel(fieldIcons[values ? "category" : kind], name),
    renderCell: (params: CellParams) => <EditableCell params={params} />,
  };
  if (kind === "number")
    return {
      ...column,
      type: "number",
      align: "left",
      headerAlign: "left",
      pastedValueParser: pastedNumber,
    };
  if (kind === "boolean")
    return {
      ...column,
      // A list, not a checkbox, so a cell can be emptied as any other can.
      type: "singleSelect",
      valueOptions: booleanOptions,
      cellClassName: "track-table-select",
      valueGetter: (_, row) => row.metadata[name] ?? "",
      pastedValueParser: (value: string) =>
        booleanOptions.find(({ label }) => sameText(label, value))?.value,
      renderEditCell: (params) => <SelectEditCell {...params} />,
      renderCell: (params: CellParams) => {
        const value = params.row.metadata[name];
        return typeof value === "boolean" ? (
          <SelectCell params={params} label={value ? "True" : "False"} />
        ) : (
          <SelectCell params={params} label="—" color="text.secondary" />
        );
      },
    };
  if (!values) return column;
  // A category filters by a list of its values, but takes any text typed or pasted in.
  return {
    ...column,
    type: "singleSelect",
    valueOptions: values,
    pastedValueParser: (value: string) => value,
    renderEditCell: (params) => <GridEditInputCell {...params} />,
  };
}

// A true or false field's choices, the last of which empties it.
const booleanOptions = [
  { value: true, label: "True" },
  { value: false, label: "False" },
  { value: "", label: "No value" },
];

const sameText = (a: string, b: string) => a.toLowerCase() === b.trim().toLowerCase();

/**
 * The table's columns: the track's name, status, type, display, and color, a column per metadata
 * field, read as its kind, and its files, then one to remove each track, whose header adds a
 * field. Only that last column pins, at the right.
 */
function tableColumns({
  rows,
  fields,
  kept,
  disabled,
  onRemove,
  setColor,
  setChannels,
  setAdding,
}: ColumnOptions): GridColDef<TrackTableRow>[] {
  const columns: GridColDef<TrackTableRow>[] = [
    {
      field: "title",
      headerName: "Track name",
      flex: 2,
      minWidth: 200,
      editable: !disabled,
      hideable: false,
      display: "flex",
      renderHeader: headerLabel(Title, "Track name"),
      renderCell: (params: CellParams) => <EditableCell params={params} />,
    },
    {
      field: "status",
      headerName: "Status",
      width: 150,
      editable: false,
      display: "flex",
      // Opens the row's panel, which says more.
      cellClassName: "track-table-opens",
      renderHeader: headerLabel(CheckCircleOutline, "Status"),
      valueGetter: (_, row) =>
        row.status.kind === "error" ? (statusLabels[row.status.code] ?? "Error") : row.status.kind,
      renderCell: ({ row }) => <StatusCell status={row.status} />,
    },
    {
      field: "type",
      headerName: "Type",
      width: 170,
      display: "flex",
      type: "singleSelect",
      editable: !disabled,
      cellClassName: "track-table-select",
      valueOptions: urlTrackTypeSchema.options.map((value) => ({
        value,
        label: urlTrackTypeLabels[value],
      })),
      // By its ID or its name, as a table's Type column takes it.
      pastedValueParser: (value: string) =>
        urlTrackTypeSchema.options.find(
          (type) => sameText(type, value) || sameText(urlTrackTypeLabels[type], value),
        ),
      renderHeader: headerLabel(ArrowDropDownCircleOutlined, "Type"),
      renderEditCell: (params) => <SelectEditCell {...params} />,
      renderCell: (params: CellParams) =>
        params.row.type === undefined ? (
          <SelectCell params={params} label="Choose a type" color="warning.main" />
        ) : (
          <SelectCell params={params} label={urlTrackTypeLabels[params.row.type]} />
        ),
    },
    {
      field: "display",
      headerName: "Display",
      width: 130,
      display: "flex",
      type: "singleSelect",
      editable: !disabled,
      cellClassName: "track-table-select",
      // The grid asks without a row to filter, and to paste.
      valueOptions: (params) => [...(params?.row?.displays ?? [])],
      pastedValueParser: (value: string, row) =>
        row.displays.find((display) => sameText(display, value)),
      renderHeader: headerLabel(VisibilityOutlined, "Display"),
      renderEditCell: (params) => <SelectEditCell {...params} />,
      renderCell: (params: CellParams) => (
        <SelectCell params={params} label={params.row.display ?? "—"} />
      ),
    },
    {
      field: "color",
      headerName: "Color",
      width: 130,
      sortable: false,
      display: "flex",
      renderHeader: headerLabel(PaletteOutlined, "Color"),
      renderCell: ({ row }) => {
        const { colors } = row;
        if (colors)
          return (
            <Button
              size="small"
              variant="ghost"
              disabled={disabled}
              aria-label={`Channel colors of ${row.title}`}
              onClick={(event) => setChannels({ id: row.id, anchor: event.currentTarget })}
              sx={{ minWidth: 0, gap: 0.5 }}
            >
              {methylCChannelSchema.options.map((channel) => (
                <ColorDot key={channel} color={colors[channel]} size={12} />
              ))}
            </Button>
          );
        if (row.color === undefined)
          return (
            <Typography variant="inherit" color="text.secondary">
              —
            </Typography>
          );
        return (
          <Button
            size="small"
            variant="ghost"
            disabled={disabled}
            aria-label={`Color of ${row.title}: ${row.color}`}
            startIcon={<ColorDot color={row.color} size={12} />}
            onClick={(event) =>
              setColor({ ids: [row.id], anchor: event.currentTarget, color: row.color! })
            }
            sx={{ fontFamily: "monospace", textTransform: "uppercase", minWidth: 0 }}
          >
            {row.color}
          </Button>
        );
      },
    },
    {
      field: "height",
      headerName: "Height",
      width: 110,
      display: "flex",
      type: "number",
      align: "left",
      headerAlign: "left",
      editable: !disabled,
      pastedValueParser: pastedNumber,
      renderHeader: headerLabel(HeightIcon, "Height"),
      renderCell: (params: CellParams) =>
        params.row.height === undefined ? (
          <Typography
            variant="inherit"
            color="text.secondary"
            title={
              params.row.type === "bam" ? "A BAM track sizes itself from its sections" : undefined
            }
          >
            —
          </Typography>
        ) : (
          <EditableCell params={params} />
        ),
    },
    ...fields.map((field) =>
      fieldColumnDef(field, rows, kept.get(fieldColumn(field.name)), disabled),
    ),
    {
      field: "source",
      // Not "Source", which is a common metadata field.
      headerName: "Files",
      flex: 1,
      minWidth: 160,
      display: "flex",
      // Opens the row's panel, which edits them.
      cellClassName: "track-table-opens",
      renderHeader: headerLabel(LinkIcon, "Files"),
      renderCell: ({ row }) => (
        <Typography variant="inherit" color="text.secondary" noWrap title={row.source}>
          {row.source}
        </Typography>
      ),
    },
    {
      field: "actions",
      width: 56,
      sortable: false,
      filterable: false,
      hideable: false,
      disableColumnMenu: true,
      resizable: false,
      display: "flex",
      align: "center",
      headerAlign: "center",
      renderHeader: () => (
        <IconButton
          size="small"
          label="Add a field"
          disabled={disabled}
          onClick={(event) => setAdding(event.currentTarget)}
        >
          <Add fontSize="small" />
        </IconButton>
      ),
      renderCell: ({ row }) => (
        <IconButton
          size="small"
          label={`Remove ${row.title}`}
          disabled={disabled}
          onClick={() => onRemove([row.id])}
        >
          <DeleteOutline fontSize="small" />
        </IconButton>
      ),
    },
  ];
  return columns.map((column) => ({ ...column, pinnable: column.field === "actions" }));
}

/**
 * Tracks to review and edit, one per row, which stay in place whatever their status: each shows
 * whether it's checked and ready, or why it needs attention, and a filter shows only those that
 * do, keeping each in place while it's fixed. Titles, types, displays, and metadata edit in their cells, from a pencil or a dropdown, a
 * double click, or Enter, and a range copied from a spreadsheet can paste into them; the color
 * opens swatches; a row's panel, opened from its chevron, status, or files, holds every other
 * setting. Selected rows change together from the bar that takes the summary's place. A field's
 * column menu renames or removes it, and the last column's header adds one.
 *
 * The table is as tall as its container lets it be, such as a dialog at its tallest.
 */
export function TrackTable({
  rows,
  fields: givenFields,
  onEdit,
  onRemove,
  onAddField,
  onRenameField,
  onRemoveField,
  renderDetails,
  disabled = false,
}: TrackTableProps) {
  const apiRef = useGridApiRef();
  const [selected, setSelected] = useState<readonly string[]>([]);
  // The rows that have needed attention since the filter for them was turned on, which it keeps
  // showing while they're fixed; undefined while every row shows.
  const [attention, setAttention] = useState<ReadonlySet<string>>();
  const [color, setColor] = useState<ColorChoice>();
  const [channels, setChannels] = useState<ChannelChoice>();
  const [adding, setAdding] = useState<HTMLElement>();
  const [renaming, setRenaming] = useState<{ name: string; anchor: HTMLElement }>();
  const failing = rows.filter(({ status }) => status.kind === "error").map(({ id }) => id);
  const failed = failing.length;
  const ready = rows.filter(({ status }) => status.kind === "ready").length;
  const checking = rows.length - failed - ready;
  const shown = attention
    ? rows.filter(({ id, status }) => attention.has(id) || status.kind === "error")
    : rows;
  // The filter turns off once its rows are all removed, so none hide behind an empty table.
  if (attention && shown.length === 0) setAttention(undefined);
  else if (attention && failing.some((id) => !attention.has(id)))
    setAttention(new Set([...attention, ...failing]));
  const present = new Set(rows.map(({ id }) => id));
  const chosen = selected.filter((id) => present.has(id));
  const channelRow = channels && rows.find(({ id }) => id === channels.id);

  const [kept, followFilters] = useFilteredKinds<ColumnKind>();
  const fields = useMemo(
    () =>
      givenFields.map((field): TableField => {
        const kind = kept.get(fieldColumn(field.name));
        return kind ? { ...field, kind: kind === "category" ? "text" : kind } : field;
      }),
    [givenFields, kept],
  );
  // The widths columns were dragged to, which new column definitions would otherwise reset.
  const [widths, setWidths] = useState<Readonly<Record<string, number>>>({});
  const columns = useMemo(
    () =>
      tableColumns({
        rows,
        fields,
        kept,
        disabled,
        onRemove,
        setColor,
        setChannels,
        setAdding,
      }).map((column) =>
        widths[column.field] === undefined
          ? column
          : { ...column, width: widths[column.field], flex: 0 },
      ),
    [rows, fields, kept, disabled, onRemove, widths],
  );

  return (
    <Box sx={{ display: "flex", flexDirection: "column", gap: 1, minHeight: 0, flex: "1 1 auto" }}>
      {/* The selected rows' bar takes the summary's place, so the table stays put. */}
      <Box sx={{ display: "flex", alignItems: "center", gap: 1, height: 40, flexShrink: 0 }}>
        {chosen.length > 0 ? (
          <BulkBar
            ids={chosen}
            rows={rows}
            fields={fields}
            disabled={disabled}
            onEdit={onEdit}
            onAddField={onAddField}
            onRemove={(ids) => {
              onRemove(ids);
              setSelected([]);
            }}
            onClear={() => setSelected([])}
          />
        ) : (
          <>
            <Typography variant="body2" color="text.secondary" role="status">
              {summary(rows.length, ready, failed, checking)}
            </Typography>
            {(attention || failed > 0) && (
              <Button
                size="small"
                variant="ghost"
                aria-pressed={attention !== undefined}
                onClick={() => setAttention(attention ? undefined : new Set(failing))}
                sx={{ ml: "auto" }}
              >
                {attention ? "Show all tracks" : `Needs attention only (${failed})`}
              </Button>
            )}
          </>
        )}
      </Box>
      {/* A tall start that shrinks to the room left, down to a floor below which the dialog scrolls. */}
      <Box
        sx={{
          display: "flex",
          flexDirection: "column",
          flex: "1 1 auto",
          height: "100vh",
          minHeight: 320,
        }}
      >
        <DataGridPremium
          apiRef={apiRef}
          aria-label="Tracks to add"
          rows={shown}
          columns={columns}
          rowHeight={40}
          columnHeaderHeight={44}
          hideFooter
          disableAggregation
          disablePivoting
          disableRowGrouping
          disableRowSelectionOnClick
          disableColumnReorder
          // The grid's own undo changes only the cells it shows, not the tracks, and takes Cmd+Z
          // from the fields in a row's panel.
          historyStackSize={0}
          checkboxSelection
          showCellVerticalBorder
          showColumnVerticalBorder
          pinnedColumns={{ right: ["actions"] }}
          rowSelectionModel={{ type: "include", ids: new Set(chosen) }}
          onRowSelectionModelChange={(model: GridRowSelectionModel) =>
            setSelected(
              shown
                .filter(({ id }) =>
                  model.type === "include" ? model.ids.has(id) : !model.ids.has(id),
                )
                .map(({ id }) => id),
            )
          }
          cellSelection
          onFilterModelChange={(model) =>
            followFilters(model, (column) => {
              const field = fields.find(({ name }) => fieldColumn(name) === column);
              if (field?.kind !== "text") return field?.kind;
              const { type } = columns.find((each) => each.field === column) ?? {};
              return type === "singleSelect" ? "category" : "text";
            })
          }
          onColumnWidthChange={({ colDef, width }) =>
            setWidths((current) => ({ ...current, [colDef.field]: width }))
          }
          isCellEditable={({ field, row }) =>
            field === "display"
              ? row.displays.length > 0
              : field !== "height" || row.height !== undefined
          }
          processRowUpdate={(next, previous) => {
            const edit = cellEdit(next, previous, fields);
            // The grid shows the row returned here a moment after this returns. The edit's own
            // rows come after it, so the grid shows them, and not the row as typed, once both have.
            if (Object.keys(edit).length > 0) setTimeout(() => onEdit([previous.id], edit));
            return next;
          }}
          onCellClick={({ id, field }, event) => {
            // A double click's second click leaves the panel as its first set it.
            if ((field === "status" || field === "source") && event.detail <= 1)
              apiRef.current?.toggleDetailPanel(id);
          }}
          getDetailPanelContent={({ row }) => <DetailPanel>{renderDetails(row.id)}</DetailPanel>}
          getDetailPanelHeight={() => "auto"}
          getRowClassName={({ row }) => `track-table-${row.status.kind}`}
          slots={{
            columnMenu: TableColumnMenu,
            detailPanelExpandIcon: ExpandIcon,
            detailPanelCollapseIcon: CollapseIcon,
          }}
          slotProps={{
            columnMenu: {
              onRename: (name: string, field: string) => {
                const anchor = apiRef.current?.getColumnHeaderElement(field);
                if (anchor) setRenaming({ name, anchor });
              },
              onRemove: onRemoveField,
            } as Partial<GridColumnMenuProps>,
          }}
          localeText={{ noRowsLabel: "No tracks to add" }}
          sx={(theme) => ({
            // A row's panel scrolls with the table, so it can stay in view as the columns do.
            "& .MuiDataGrid-detailPanel": { overflow: "visible" },
            "& .track-table-error": { bgcolor: alpha(theme.palette.error.main, 0.06) },
            "& .track-table-error:hover": { bgcolor: alpha(theme.palette.error.main, 0.1) },
            "& .track-table-opens": { cursor: "pointer" },
            // A dropdown cell's editor stays where its box was, without the editing cell's shadow.
            "& .MuiDataGrid-cell.track-table-select.MuiDataGrid-cell--editing": {
              px: "10px",
              alignItems: "center",
              boxShadow: "none",
              bgcolor: "transparent",
              "& .MuiFormControl-root": { minWidth: 0, maxWidth: 1 },
              "& .MuiInputBase-root": { height: 28 },
            },
            // A cell's pencil shows while the pointer is over it or it has focus, and always on
            // a touch screen.
            "& .track-table-edit": {
              opacity: 0,
              transition: theme.transitions.create("opacity", {
                duration: theme.transitions.duration.shortest,
              }),
            },
            "& .MuiDataGrid-cell:hover .track-table-edit, & .MuiDataGrid-cell:focus-within .track-table-edit":
              { opacity: 1 },
            "@media (hover: none)": { "& .track-table-edit": { opacity: 1 } },
          })}
        />
      </Box>
      <ColorPopover
        choice={color}
        onPick={(picked) => {
          if (!color) return;
          onEdit(color.ids, { color: picked });
          setColor({ ...color, color: picked });
        }}
        onClose={() => setColor(undefined)}
      />
      <ChannelColorsPopover
        anchor={channelRow ? channels.anchor : undefined}
        colors={channelRow?.colors}
        onPick={(channel, picked) => {
          if (channelRow?.colors)
            onEdit([channelRow.id], { colors: { ...channelRow.colors, [channel]: picked } });
        }}
        onClose={() => setChannels(undefined)}
      />
      <FieldPopover
        anchor={adding}
        title="Add a field"
        kinds
        confirmLabel="Add field"
        onConfirm={onAddField}
        onClose={() => setAdding(undefined)}
      />
      <FieldPopover
        anchor={renaming?.anchor}
        title={`Rename ${renaming?.name ?? "field"}`}
        initialName={renaming?.name}
        confirmLabel="Rename"
        onConfirm={(name) => (renaming ? onRenameField(renaming.name, name) : undefined)}
        onClose={() => setRenaming(undefined)}
      />
    </Box>
  );
}

const counted = (n: number, noun: string) => `${n} ${noun}${n === 1 ? "" : "s"}`;

/** "7 tracks · 5 ready · 2 need attention", leaving out what's none. */
function summary(total: number, ready: number, failed: number, checking: number) {
  return [
    counted(total, "track"),
    ...(checking > 0 ? [`${checking} checking`] : []),
    ...(ready > 0 ? [`${ready} ready`] : []),
    ...(failed > 0 ? [`${failed} ${failed === 1 ? "needs" : "need"} attention`] : []),
  ].join(" · ");
}
