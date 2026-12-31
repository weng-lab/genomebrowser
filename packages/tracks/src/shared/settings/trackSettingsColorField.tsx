import {
  ColorField,
  ColorFieldProvider,
  type ColorFieldProps,
  type TrackMutationResult,
} from "@weng-lab/genomebrowser";
import type { ComponentType, ReactNode } from "react";

/** @deprecated Use `ColorFieldProps` from `@weng-lab/genomebrowser`. */
export type TrackSettingsColorFieldProps = Omit<ColorFieldProps, "onCommit"> & {
  onCommit: (color: string) => TrackMutationResult;
};

/** @deprecated Use `ColorFieldProviderProps` from `@weng-lab/genomebrowser`. */
export type TrackSettingsColorFieldProviderProps = {
  component: ComponentType<TrackSettingsColorFieldProps>;
  children: ReactNode;
};

/** @deprecated Use `ColorField` from `@weng-lab/genomebrowser`. */
export function TrackSettingsColorField(props: TrackSettingsColorFieldProps) {
  return <ColorField {...props} />;
}

/** @deprecated Use `ColorFieldProvider` from `@weng-lab/genomebrowser`. */
export function TrackSettingsColorFieldProvider({
  component,
  children,
}: TrackSettingsColorFieldProviderProps) {
  // Track forms pass track mutation results. Other forms, such as the highlight form, reject
  // with their own codes, which this older contract never promised to tell apart.
  return (
    <ColorFieldProvider component={component as ComponentType<ColorFieldProps>}>
      {children}
    </ColorFieldProvider>
  );
}
