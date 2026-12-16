import { maxRowsSchema, minimumRowHeight } from "../layout";
import { TrackDimensionField } from "./trackDimensionField";
import { TrackSettingsNumberField } from "./trackSettingsNumberField";
import type { TrackSettingsNumberFieldProps } from "./trackSettingsNumberField";

type RowFieldProps = Pick<TrackSettingsNumberFieldProps, "value" | "onCommit">;

export function RowHeightField(props: RowFieldProps & { onApplyToAll: RowFieldProps["onCommit"] }) {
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

export function MaxRowsField(
  props: RowFieldProps & Pick<TrackSettingsNumberFieldProps, "inputMode" | "step">,
) {
  return (
    <TrackSettingsNumberField
      label="Maximum rows"
      min={1}
      validate={(value) =>
        maxRowsSchema.safeParse(value).success ? undefined : "Enter an integer from 1 to 10000."
      }
      {...props}
    />
  );
}
