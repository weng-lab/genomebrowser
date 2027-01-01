"use client";

import Add from "@mui/icons-material/Add";
import EditNote from "@mui/icons-material/EditNote";
import HeightIcon from "@mui/icons-material/Height";
import PaletteOutlined from "@mui/icons-material/PaletteOutlined";
import VisibilityOutlined from "@mui/icons-material/VisibilityOutlined";
import Box from "@mui/material/Box";
import Popover from "@mui/material/Popover";
import Typography from "@mui/material/Typography";
import type { TrackMetadata } from "@weng-lab/genomebrowser";
import { useState, type FormEvent } from "react";
import { swatchColors } from "../../../shared/ui/color";
import { ActionMenu, MenuAction } from "../../../shared/ui/ActionMenu";
import { Button } from "../../../shared/ui/Button";
import { SelectField } from "../../../shared/ui/SelectField";
import { SwatchPicker } from "../../../shared/ui/SwatchPicker";
import { TextField } from "../../../shared/ui/TextField";
import { tokens } from "../../../shared/ui/tokens";
import {
  methylCChannelLabels,
  methylCChannelSchema,
  type MethylCChannel,
} from "../../browser/urlTrackTypes";
import {
  cellValue,
  fieldNameProblem,
  type FieldKind,
  type TableField,
  type TrackTableRow,
} from "../tableRows";
import type { RowEdit } from "../trackEdits";
import { BarButton } from "./SelectionToolbar";

const editorSlotProps = { paper: { sx: { borderRadius: tokens.radius.overlay } } };

/**
 * What to change on the chosen tracks together: their color, display, height, or a metadata field.
 * Each control takes the tracks it can change, and is off when that's none. For a
 * `SelectionToolbar`.
 */
export function SelectionEdits({
  rows,
  fields,
  disabled = false,
  onEdit,
  onAddField,
}: {
  /** The chosen tracks. */
  rows: readonly TrackTableRow[];
  fields: readonly TableField[];
  disabled?: boolean;
  onEdit: (ids: readonly string[], edit: RowEdit) => void;
  onAddField: (name: string, kind: FieldKind) => string | undefined;
}) {
  const [color, setColor] = useState<ColorChoice>();
  const [setting, setSetting] = useState<HTMLElement>();
  const ids = rows.map(({ id }) => id);
  const colored = rows.filter(({ color }) => color !== undefined);
  // Each display some chosen track has; a track whose type lacks one keeps its own.
  const displays = [...new Set(rows.flatMap(({ displays }) => displays))];
  return (
    <>
      <BarButton
        icon={<PaletteOutlined />}
        label="Color"
        popup="dialog"
        disabled={disabled || colored.length === 0}
        onClick={(event) =>
          setColor({
            ids: colored.map(({ id }) => id),
            anchor: event.currentTarget,
            color: colored[0].color ?? "",
          })
        }
      />
      <ActionMenu
        label="Display of the selected tracks"
        trigger={({ open, controls, onClick }) => (
          <BarButton
            icon={<VisibilityOutlined />}
            label="Display"
            popup="menu"
            open={open}
            controls={controls}
            disabled={disabled || displays.length === 0}
            onClick={onClick}
          />
        )}
      >
        {displays.map((display) => (
          <MenuAction
            key={display}
            label={display}
            onClick={() =>
              onEdit(
                rows.filter((row) => row.displays.includes(display)).map(({ id }) => id),
                { display },
              )
            }
          />
        ))}
      </ActionMenu>
      <HeightAction rows={rows} disabled={disabled} onEdit={onEdit} />
      <BarButton
        icon={<EditNote />}
        label="Set field"
        popup="dialog"
        disabled={disabled}
        onClick={(event) => setSetting(event.currentTarget)}
      />
      <ColorPopover
        choice={color}
        onPick={(picked) => {
          if (!color) return;
          onEdit(color.ids, { color: picked });
          setColor({ ...color, color: picked });
        }}
        onClose={() => setColor(undefined)}
      />
      <Popover
        open={setting !== undefined}
        anchorEl={setting}
        onClose={() => setSetting(undefined)}
        slotProps={editorSlotProps}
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
    </>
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
      <BarButton
        icon={<HeightIcon />}
        label="Height"
        popup="dialog"
        disabled={disabled || sized.length === 0}
        onClick={(event) => setAnchor(event.currentTarget)}
      />
      <Popover
        open={anchor !== undefined}
        anchorEl={anchor}
        onClose={() => setAnchor(undefined)}
        slotProps={editorSlotProps}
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

/** As wide as a row of swatches, so its + stays on the row. */
const swatchPopoverSx = {
  p: 1.5,
  width: "max-content",
  maxWidth: 1,
  display: "flex",
  flexDirection: "column",
} as const;

/** The rows whose color to choose, from where, and the color they start from. */
export type ColorChoice = { ids: readonly string[]; anchor: HTMLElement; color: string };

/**
 * The color swatches, any color, for the rows chosen. Choosing one closes it, while arrow keys try
 * each color in turn and leave it open.
 */
export function ColorPopover({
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
      slotProps={editorSlotProps}
      anchorOrigin={{ vertical: "bottom", horizontal: "left" }}
    >
      <Box sx={[swatchPopoverSx, { gap: 1 }]}>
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

/** The methylC row whose colors to choose, and from where. */
export type ChannelChoice = { id: string; anchor: HTMLElement };

/** A methylC track's colors, a row of swatches per channel, which stays open to set several. */
export function ChannelColorsPopover({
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
      slotProps={editorSlotProps}
      anchorOrigin={{ vertical: "bottom", horizontal: "left" }}
    >
      <Box sx={[swatchPopoverSx, { gap: 1.25 }]}>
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
export function FieldPopover({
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
      slotProps={editorSlotProps}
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
