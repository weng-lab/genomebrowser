import Checkbox from "@mui/material/Checkbox";
import FormControl from "@mui/material/FormControl";
import InputLabel from "@mui/material/InputLabel";
import ListItemText from "@mui/material/ListItemText";
import ListSubheader from "@mui/material/ListSubheader";
import MenuItem from "@mui/material/MenuItem";
import Select from "@mui/material/Select";
import TextField from "@mui/material/TextField";
import { useId, useState } from "react";

export function TrackSettingsMultiSelectField<T extends string>({
  label,
  options,
  value,
  onChange,
  emptyText,
  allText,
  searchLabel,
}: {
  label: string;
  options: readonly (readonly [T, string])[];
  value: T[];
  onChange: (values: T[]) => void;
  emptyText?: string;
  allText?: string;
  searchLabel?: string;
}) {
  const id = useId();
  const [query, setQuery] = useState("");
  const labels = new Map(options);
  const selectedKeys = new Set(value);
  const term = query.trim().toLocaleLowerCase();
  const shown = term
    ? options.filter(([, text]) => text.toLocaleLowerCase().includes(term))
    : options;

  return (
    <FormControl size="small" fullWidth>
      <InputLabel id={id} shrink={emptyText === undefined ? undefined : true}>
        {label}
      </InputLabel>
      <Select<T[]>
        labelId={id}
        label={label}
        multiple
        displayEmpty={emptyText !== undefined}
        notched={emptyText === undefined ? undefined : true}
        value={value}
        onClose={() => setQuery("")}
        onChange={({ target }) => {
          if (typeof target.value !== "string") onChange(target.value);
        }}
        renderValue={(selected) => {
          if (!selected.length) return emptyText;
          if (allText && options.every(([key]) => selectedKeys.has(key))) return allText;
          return selected.map((key) => labels.get(key) ?? key).join(", ");
        }}
      >
        {searchLabel && (
          <ListSubheader sx={{ py: 1 }}>
            <TextField
              size="small"
              fullWidth
              label={searchLabel}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (!["Escape", "Tab", "ArrowDown", "ArrowUp"].includes(event.key)) {
                  event.stopPropagation();
                }
              }}
            />
          </ListSubheader>
        )}
        {shown.map(([key, text]) => (
          <MenuItem key={key} value={key}>
            <Checkbox checked={selectedKeys.has(key)} tabIndex={-1} aria-hidden />
            <ListItemText primary={text} />
          </MenuItem>
        ))}
        {searchLabel && shown.length === 0 && <ListSubheader>No matching options</ListSubheader>}
      </Select>
    </FormControl>
  );
}
