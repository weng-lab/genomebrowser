import { maxRowsSchema, minimumRowHeight } from "../layout";
import { TrackDimensionField } from "./trackDimensionField";
import {
  TrackSettingsNumberField,
  type TrackSettingsNumberFieldProps,
} from "./trackSettingsNumberField";

type RowFieldProps = Pick<TrackSettingsNumberFieldProps, "value" | "onCommit">;

export function RowHeightField(
  props: RowFieldProps & { onApplyToAll?: RowFieldProps["onCommit"] },
) {
  return (
    <TrackDimensionField
      label="Row height"
      min={minimumRowHeight}
      validate={(rowHeight) =>
        rowHeight >= minimumRowHeight
          ? undefined
          : `Enter a row height of at least ${minimumRowHeight}.`
      }
      {...props}
    />
  );
}

export function MaxRowsField({
  schema = maxRowsSchema,
  ...props
}: RowFieldProps &
  Pick<TrackSettingsNumberFieldProps, "inputMode" | "step"> & { schema?: typeof maxRowsSchema }) {
  return (
    <TrackSettingsNumberField
      label="Maximum rows"
      min={schema.minValue ?? undefined}
      validate={(value) =>
        schema.safeParse(value).success
          ? undefined
          : `Enter an integer from ${schema.minValue} to ${schema.maxValue}.`
      }
      {...props}
    />
  );
}
