import MenuItem from "@mui/material/MenuItem";
import TextField from "@mui/material/TextField";
import type { TextFieldProps } from "@mui/material/TextField";

export function TrackSettingsSelectField<Option extends string>({
  label,
  value,
  options,
  labels,
  error,
  sx,
  onChange,
}: {
  label: string;
  value: Option;
  options: readonly Option[];
  labels?: Partial<Record<Option, string>>;
  error?: string;
  sx?: TextFieldProps["sx"];
  onChange: (value: Option) => void;
}) {
  return (
    <TextField
      select
      fullWidth
      size="small"
      label={label}
      value={value}
      error={error !== undefined}
      helperText={error}
      sx={sx}
      onChange={(event) => {
        const option = options.find((candidate) => candidate === event.target.value);
        if (option !== undefined) {
          onChange(option);
        }
      }}
    >
      {options.map((option) => (
        <MenuItem key={option} value={option}>
          {labels?.[option] ?? option}
        </MenuItem>
      ))}
    </TextField>
  );
}
