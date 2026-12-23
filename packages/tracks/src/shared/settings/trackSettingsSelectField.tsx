import MenuItem from "@mui/material/MenuItem";
import TextField, { type TextFieldProps } from "@mui/material/TextField";

export function TrackSettingsSelectField<Option extends string>({
  label,
  value,
  options,
  labels,
  disabled,
  error,
  sx,
  onChange,
}: {
  label: string;
  value: Option;
  options: readonly Option[];
  labels?: Partial<Record<Option, string>>;
  disabled?: boolean;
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
      disabled={disabled}
      error={error !== undefined}
      helperText={error}
      sx={sx}
      onChange={(event) => {
        const option = options.find((candidate) => candidate === event.target.value);
        if (option !== undefined) onChange(option);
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
