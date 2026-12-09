import type { SVGProps } from "react";

export type FeatureEvents = Pick<
  SVGProps<SVGElement>,
  | "role"
  | "aria-label"
  | "tabIndex"
  | "onClick"
  | "onKeyDown"
  | "onMouseEnter"
  | "onMouseLeave"
  | "style"
>;
