"use client";

import Add from "@mui/icons-material/Add";
import ArrowDropDown from "@mui/icons-material/ArrowDropDown";
import ArrowDropDownCircleOutlined from "@mui/icons-material/ArrowDropDownCircleOutlined";
import CheckBoxOutlined from "@mui/icons-material/CheckBoxOutlined";
import CheckCircle from "@mui/icons-material/CheckCircle";
import CheckCircleOutline from "@mui/icons-material/CheckCircleOutline";
import EditOutlined from "@mui/icons-material/EditOutlined";
import ErrorOutline from "@mui/icons-material/ErrorOutline";
import HeightIcon from "@mui/icons-material/Height";
import InsertDriveFileOutlined from "@mui/icons-material/InsertDriveFileOutlined";
import LinkIcon from "@mui/icons-material/Link";
import Numbers from "@mui/icons-material/Numbers";
import PaletteOutlined from "@mui/icons-material/PaletteOutlined";
import Title from "@mui/icons-material/Title";
import VisibilityOutlined from "@mui/icons-material/VisibilityOutlined";
import Box from "@mui/material/Box";
import ButtonBase from "@mui/material/ButtonBase";
import CircularProgress from "@mui/material/CircularProgress";
import MenuItem from "@mui/material/MenuItem";
import Select from "@mui/material/Select";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import {
  GridEditInputCell,
  isGroupingColumn,
  useGridApiContext,
  type GridColDef,
  type GridRenderCellParams,
  type GridRenderEditCellParams,
} from "@mui/x-data-grid-premium";
import type { TrackMetadata } from "@weng-lab/genomebrowser";
import type { ReactNode } from "react";
import { Button } from "../../../shared/ui/Button";
import { ColorDot } from "../../../shared/ui/ColorDot";
import { IconButton } from "../../../shared/ui/IconButton";
import { SelectHeading } from "../../../shared/ui/SelectField";
import {
  methylCChannelSchema,
  typeNamed,
  urlTrackFileTypes,
  urlTrackTypeLabels,
  type UrlTrackType,
} from "../../browser/urlTrackTypes";
import {
  metadataLabel,
  type FieldKind,
  type RowStatus,
  type TableField,
  type TrackTableRow,
} from "../tableRows";
import { listedValues } from "../views";
import type { ChannelChoice, ColorChoice } from "./TrackEditControls";

/** A metadata field's column, named apart from the table's own columns. */
export const fieldColumn = (name: string) => `metadata:${name}`;
/** The metadata field a column shows, or undefined for one of the table's own. */
export const columnField = (column: string) =>
  column.startsWith("metadata:") ? column.slice("metadata:".length) : undefined;

/** What a row whose type isn't known asks for. */
const noType = "Choose a type";

/** Short words for why a row needs attention, by failure code. The row's panel says more. */
const statusLabels: Record<string, string> = {
  INVALID_URL: "Invalid URL",
  MISSING_URL: "Missing file",
  INVALID_FILES: "Wrong files",
  UNKNOWN_TYPE: noType,
  UNSUPPORTED_FORMAT: "Text format",
  LIBRARY_TRACK: "In the Library",
  UNREACHABLE: "Can't reach",
  NO_RANGE_SUPPORT: "No byte ranges",
  UNREADABLE: "Can't read",
  INVALID_COLOR: "Invalid color",
  INVALID_HEIGHT: "Too short",
  METADATA_TOO_LARGE: "Too much metadata",
  INVALID_METADATA: "Check fields",
  NOT_SAVED: "Not saved",
  TYPE_NOT_CHANGED: "Type not changed",
};

/** A row's status in words, with the reason it needs attention as its tooltip. */
function StatusCell({ status }: { status: RowStatus }) {
  if (status.kind === "saved") return null;
  if (status.kind === "checking" || status.kind === "saving")
    return (
      <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
        <CircularProgress size={14} aria-hidden />
        <span>{status.kind === "checking" ? "Checking…" : "Saving…"}</span>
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

type CellParams = GridRenderCellParams<TrackTableRow>;

/**
 * Draws a track's cell. A group's row has no track, so its cells are empty but for the one that
 * names it, which the grid draws with the column it's grouped by.
 */
const ofTrack = (draw: (params: CellParams) => ReactNode) => (params: CellParams) => {
  const { rowNode, field, formattedValue } = params;
  if (rowNode.type === "leaf") return draw(params);
  if (rowNode.type !== "group" || !isGroupingColumn(field)) return null;
  return String(formattedValue ?? rowNode.groupingKey);
};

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
          className={pencilClass}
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

/** A cell's pencil, which the table shows while the pointer is over the cell or it has focus. */
export const pencilClass = "track-table-edit";
/** A dropdown cell, whose editor the table draws in place of its box. */
export const selectClass = "track-table-select";
/** A cell whose click opens the row's panel. */
export const opensClass = "track-table-opens";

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

/** An option of a dropdown cell, under a heading that options next to it can share. */
type CellOption = { value: string | boolean; label: string; heading?: string };

/**
 * A dropdown cell's editor, drawn as the cell's box at rest so its list opens from that box, which
 * saves a choice once it's made, not once the cell is left. The grid's own has no headings, and
 * loses a choice made with Enter, as it stops editing before it sets the value.
 */
function SelectEditCell({
  params: { id, field, value },
  options,
  empty,
}: {
  params: GridRenderEditCellParams<TrackTableRow>;
  options: readonly CellOption[];
  /** What the box reads until an option is chosen. */
  empty?: string;
}) {
  const apiRef = useGridApiContext();
  const chosen = options.findIndex((option) => option.value === value);
  return (
    <Select
      open
      size="small"
      displayEmpty
      value={chosen === -1 ? "" : chosen}
      renderValue={() => options[chosen]?.label ?? empty}
      onChange={(event) => {
        const next = options[Number(event.target.value)].value;
        // oxlint-disable-next-line typescript/no-floating-promises -- Resolves to whether the value is valid, which any option is.
        void apiRef.current.setEditCellValue({ id, field, value: next }, event);
      }}
      onClose={() => {
        // Also follows a choice. The key or click that made it can reach the grid after this, and
        // stop the cell first.
        setTimeout(() => {
          if (apiRef.current.getCellMode(id, field) === "edit")
            apiRef.current.stopCellEditMode({ id, field });
        });
      }}
      sx={{
        ...selectBoxSx,
        "& .MuiSelect-select": { py: 0, pl: 1, pr: "22px !important", minHeight: 0 },
        "& .MuiSelect-icon": { right: 2, fontSize: 20, color: "action.active" },
        "& .MuiOutlinedInput-notchedOutline, &.Mui-focused .MuiOutlinedInput-notchedOutline": {
          borderWidth: 1,
          borderColor: "text.secondary",
        },
      }}
    >
      {options.flatMap(({ label, heading }, index) => [
        heading !== undefined && heading !== options[index - 1]?.heading && (
          <SelectHeading key={`heading:${heading}`}>{heading}</SelectHeading>
        ),
        <MenuItem key={label} value={index}>
          {label}
        </MenuItem>,
      ])}
    </Select>
  );
}

const typeOption = (type: UrlTrackType): CellOption => ({
  value: urlTrackTypeLabels[type],
  label: urlTrackTypeLabels[type],
  heading: urlTrackFileTypes[type],
});

/** The header icon for a metadata field, by how its values are read. */
const fieldIcons: Record<ColumnKind, typeof Title> = {
  text: Title,
  number: Numbers,
  boolean: CheckBoxOutlined,
  category: ArrowDropDownCircleOutlined,
};

/** How a field's column reads its values: as its kind, or as a category, text listed to filter by. */
export type ColumnKind = FieldKind | "category";

/**
 * A metadata field's column, read as its kind: a category's lists its values to filter by. `kept`
 * is whether text is a category while the column is filtered, whatever its values.
 */
function fieldColumnDef(
  { name, kind }: TableField,
  rows: readonly TrackTableRow[],
  kept: ColumnKind | undefined,
  editable: boolean,
): GridColDef<TrackTableRow> {
  const values =
    kind === "text"
      ? listedValues(
          rows.flatMap(({ metadata }) => metadata[name] ?? []),
          kept === "category" || kept === "text" ? kept : undefined,
        )
      : undefined;
  // The grid asks group rows too, which have no track.
  const value = ({ metadata }: Partial<TrackTableRow>) => metadata?.[name] ?? undefined;
  const column: GridColDef<TrackTableRow> = {
    field: fieldColumn(name),
    headerName: metadataLabel(name),
    flex: 1,
    minWidth: 130,
    editable,
    display: "flex",
    valueGetter: (_, row) => value(row),
    // Into the row's metadata, as the table shows it until the edit comes back in its rows.
    valueSetter: (value, row) => ({
      ...row,
      metadata: { ...row.metadata, [name]: value as TrackMetadata[string] },
    }),
    renderHeader: headerLabel(fieldIcons[values ? "category" : kind], metadataLabel(name)),
    renderCell: ofTrack((params) => <EditableCell params={params} />),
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
      cellClassName: selectClass,
      // A group row has none, and a track without a value has the choice that says so.
      valueGetter: (_, row: Partial<TrackTableRow>) => row.metadata && (row.metadata[name] ?? ""),
      pastedValueParser: (value: string) =>
        booleanOptions.find(({ label }) => sameText(label, value))?.value,
      // Groups go by name, as the grid shows a group's own value.
      groupingValueGetter: (_: never, row: Partial<TrackTableRow>) => {
        const held = value(row);
        return typeof held === "boolean" ? (held ? "True" : "False") : undefined;
      },
      renderEditCell: (params) => <SelectEditCell params={params} options={booleanOptions} />,
      renderCell: ofTrack((params) => {
        const value = params.row.metadata[name];
        return typeof value === "boolean" ? (
          <SelectCell params={params} label={value ? "True" : "False"} />
        ) : (
          <SelectCell params={params} label="—" color="text.secondary" />
        );
      }),
    };
  // A text column can hold a number or true or false among its text, which sorts and filters as text.
  const text = (row: Partial<TrackTableRow>) => {
    const held = value(row);
    return held === undefined ? undefined : String(held);
  };
  const asText = { ...column, valueGetter: (_: never, row: TrackTableRow) => text(row) };
  if (!values) return asText;
  // A category filters by a list of its values, but takes any text typed or pasted in.
  return {
    ...asText,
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

type ColumnOptions = {
  /** All of the page's tracks, which the columns and their filters describe. */
  rows: readonly TrackTableRow[];
  fields: readonly TableField[];
  /** The kinds filtered columns keep, by column. */
  kept: ReadonlyMap<string, ColumnKind>;
  /** Whether the tracks can be edited, or are only listed, with fewer of their settings. */
  editable: boolean;
  /** Whether a column says how each track stands. Without one, a track's name says when it isn't saved. */
  status: boolean;
  /** The page's own column after the name. */
  session?: GridColDef<TrackTableRow>;
  /** What the last column offers for a row, or undefined for a table without one. */
  renderActions?: (row: TrackTableRow) => ReactNode;
  /** Opens the color swatches for a row, from its cell. */
  setColor: (choice: ColorChoice) => void;
  /** Opens a methylC row's channel colors, from its cell. */
  setChannels: (choice: ChannelChoice) => void;
  /** Opens the form that adds a field, from the last column's header. */
  setAdding: (anchor: HTMLElement) => void;
};

/** The last column, pinned at the right, whose header adds a field. */
export const actionsField = "actions";

/** The distinct values a column has, in order, to filter by. */
const valuesOf = (
  rows: readonly TrackTableRow[],
  value: (row: TrackTableRow) => string | undefined,
) => [...new Set(rows.flatMap((row) => value(row) ?? []))].toSorted((a, b) => a.localeCompare(b));

/**
 * A track's name, set in under the groups it's in, with whether an edit of it is on its way or
 * needs attention, in a table without a column for that.
 */
function NameCell({ params, status }: { params: CellParams; status: boolean }) {
  const { row, rowNode } = params;
  return (
    <Box
      sx={{
        display: "flex",
        alignItems: "center",
        width: 1,
        height: 1,
        minWidth: 0,
        pl: rowNode.depth * 2,
      }}
    >
      <EditableCell params={params}>
        <Box sx={{ display: "flex", alignItems: "center", gap: 1, minWidth: 0 }}>
          <Typography variant="inherit" noWrap>
            {row.title}
          </Typography>
          {!status && row.status.kind !== "saved" && (
            <Box sx={{ flexShrink: 0, color: "text.secondary", fontSize: "caption.fontSize" }}>
              <StatusCell status={row.status} />
            </Box>
          )}
        </Box>
      </EditableCell>
    </Box>
  );
}

/**
 * The table's columns: a track's name, how it stands, its type, display, color, and height, a
 * column per metadata field, read as its kind, and its files, then the actions the page offers,
 * under a button that adds a field. Tracks that are only listed show their name, type, file type,
 * and metadata. Only the page's column and the actions pin, at the right.
 */
export function tableColumns(options: ColumnOptions): GridColDef<TrackTableRow>[] {
  const { rows, fields, kept, editable, status, session, renderActions } = options;
  const columns: GridColDef<TrackTableRow>[] = [
    {
      field: "title",
      headerName: "Name",
      flex: 2,
      minWidth: 220,
      editable,
      hideable: false,
      display: "flex",
      renderHeader: headerLabel(Title, "Name"),
      renderCell: ofTrack((params) => <NameCell params={params} status={status} />),
    },
    { field: "assembly", headerName: "Assembly", width: 115, groupable: false },
    ...(status ? [statusColumn] : []),
    ...(session ? [session] : []),
    typeColumn(rows, editable),
    fileTypeColumn(rows),
    ...(editable ? settingColumns(options) : []),
    ...fields.map((field) =>
      fieldColumnDef(field, rows, kept.get(fieldColumn(field.name)), editable),
    ),
    ...(editable ? [filesColumn] : []),
    ...(renderActions ? [actionsColumn(options, renderActions)] : []),
  ];
  return columns.map((column) => ({ ...column, pinnable: false }));
}

const statusColumn: GridColDef<TrackTableRow> = {
  field: "status",
  headerName: "Status",
  width: 150,
  display: "flex",
  // Opens the row's panel, which says more.
  cellClassName: opensClass,
  renderHeader: headerLabel(CheckCircleOutline, "Status"),
  valueGetter: (_, row) =>
    row.status.kind === "error" ? (statusLabels[row.status.code] ?? "Error") : row.status.kind,
  renderCell: ({ row }) => <StatusCell status={row.status} />,
};

function typeColumn(rows: readonly TrackTableRow[], editable: boolean): GridColDef<TrackTableRow> {
  const labels = valuesOf(rows, ({ type }) => type);
  return {
    field: "type",
    headerName: "Track type",
    width: 205,
    display: "flex",
    type: "singleSelect",
    editable,
    cellClassName: selectClass,
    // A row's own choices to change it, and the types there are to filter by.
    valueOptions: (params) => params?.row?.types?.map((type) => urlTrackTypeLabels[type]) ?? labels,
    // By any name a spreadsheet's Track type column takes.
    pastedValueParser: (value: string, row) => {
      const type = typeNamed(value);
      return type && row.types.includes(type) ? urlTrackTypeLabels[type] : undefined;
    },
    renderHeader: headerLabel(ArrowDropDownCircleOutlined, "Track type"),
    renderEditCell: (params) => (
      <SelectEditCell params={params} options={params.row.types.map(typeOption)} empty={noType} />
    ),
    renderCell: ofTrack((params) =>
      params.row.type === undefined ? (
        <SelectCell params={params} label={noType} color="warning.main" />
      ) : (
        <SelectCell params={params} label={params.row.type} />
      ),
    ),
  };
}

const fileTypeColumn = (rows: readonly TrackTableRow[]): GridColDef<TrackTableRow> => ({
  field: "fileType",
  headerName: "File type",
  width: 115,
  display: "flex",
  type: "singleSelect",
  valueOptions: valuesOf(rows, ({ fileType }) => fileType),
  renderHeader: headerLabel(InsertDriveFileOutlined, "File type"),
});

/** The settings every type has a form of: its display, color, and height. */
function settingColumns({ setColor, setChannels }: ColumnOptions): GridColDef<TrackTableRow>[] {
  return [
    {
      field: "display",
      headerName: "Display",
      width: 115,
      display: "flex",
      type: "singleSelect",
      editable: true,
      cellClassName: selectClass,
      // The grid asks without a row to filter, and to paste.
      valueOptions: (params) => [...(params?.row?.displays ?? [])],
      pastedValueParser: (value: string, row) =>
        row.displays.find((display) => sameText(display, value)),
      renderHeader: headerLabel(VisibilityOutlined, "Display"),
      renderEditCell: (params) => (
        <SelectEditCell
          params={params}
          options={params.row.displays.map((display) => ({ value: display, label: display }))}
        />
      ),
      renderCell: ofTrack((params) => (
        <SelectCell params={params} label={params.row.display ?? "—"} />
      )),
    },
    {
      field: "color",
      headerName: "Color",
      width: 130,
      sortable: false,
      display: "flex",
      renderHeader: headerLabel(PaletteOutlined, "Color"),
      renderCell: ofTrack(({ row }) => (
        <ColorCell row={row} setColor={setColor} setChannels={setChannels} />
      )),
    },
    {
      field: "height",
      headerName: "Height",
      width: 100,
      display: "flex",
      type: "number",
      align: "left",
      headerAlign: "left",
      editable: true,
      pastedValueParser: pastedNumber,
      renderHeader: headerLabel(HeightIcon, "Height"),
      renderCell: ofTrack((params) =>
        params.row.height === undefined ? (
          <Typography
            variant="inherit"
            color="text.secondary"
            title={params.row.type && "A track of this type sizes itself to what it draws"}
          >
            —
          </Typography>
        ) : (
          <EditableCell params={params} />
        ),
      ),
    },
  ];
}

/** A track's color, or a methylC track's colors by channel, which open the swatches. */
function ColorCell({
  row,
  setColor,
  setChannels,
}: { row: TrackTableRow } & Pick<ColumnOptions, "setColor" | "setChannels">) {
  const { id, title, color, colors } = row;
  if (colors)
    return (
      <Button
        size="small"
        variant="ghost"
        aria-label={`Channel colors of ${title}`}
        onClick={(event) => setChannels({ id, anchor: event.currentTarget })}
        sx={{ minWidth: 0, gap: 0.5 }}
      >
        {methylCChannelSchema.options.map((channel) => (
          <ColorDot key={channel} color={colors[channel]} size={12} />
        ))}
      </Button>
    );
  if (color === undefined)
    return (
      <Typography variant="inherit" color="text.secondary">
        —
      </Typography>
    );
  return (
    <Button
      size="small"
      variant="ghost"
      aria-label={`Color of ${title}: ${color}`}
      startIcon={<ColorDot color={color} size={12} />}
      onClick={(event) => setColor({ ids: [id], anchor: event.currentTarget, color })}
      sx={{ fontFamily: "monospace", textTransform: "uppercase", minWidth: 0 }}
    >
      {color}
    </Button>
  );
}

const filesColumn: GridColDef<TrackTableRow> = {
  field: "source",
  // Not "Source", which is a common metadata field.
  headerName: "Files",
  flex: 1,
  minWidth: 160,
  display: "flex",
  // Opens the row's panel, which edits them.
  cellClassName: opensClass,
  renderHeader: headerLabel(LinkIcon, "Files"),
  renderCell: ofTrack(({ row }) => (
    <Typography variant="inherit" color="text.secondary" noWrap title={row.source}>
      {row.source}
    </Typography>
  )),
};

const actionsColumn = (
  { editable, setAdding }: ColumnOptions,
  renderActions: (row: TrackTableRow) => ReactNode,
): GridColDef<TrackTableRow> => ({
  field: actionsField,
  headerName: "",
  width: 60,
  sortable: false,
  filterable: false,
  hideable: false,
  disableColumnMenu: true,
  resizable: false,
  display: "flex",
  align: "center",
  headerAlign: "center",
  ...(editable && {
    renderHeader: () => (
      <IconButton
        size="small"
        label="Add a field"
        onClick={(event) => setAdding(event.currentTarget)}
      >
        <Add fontSize="small" />
      </IconButton>
    ),
  }),
  renderCell: ofTrack(({ row }) => renderActions(row)),
});
