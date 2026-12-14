import { useInteraction, useTooltip } from "@weng-lab/genomebrowser";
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

export function useFeatureEvents<Item, Config>(openDetails?: (item: Item) => void) {
  const interaction = useInteraction<Item>();
  const tooltip = useTooltip<Item, Config>();

  return (item: Item, label: string, focusable: boolean): FeatureEvents => {
    const canActivate = Boolean(interaction?.onClick || openDetails);
    const interactive = focusable && canActivate;
    const activate = () => {
      tooltip.hide();
      if (interaction?.onClick) interaction.onClick(item);
      else openDetails?.(item);
    };

    return {
      role: interactive ? "button" : undefined,
      "aria-label": interactive ? label : undefined,
      tabIndex: interactive ? 0 : undefined,
      style: { cursor: canActivate ? "pointer" : "default" },
      onClick: canActivate ? activate : undefined,
      onKeyDown: interactive
        ? (event) => {
            if (event.key !== "Enter" && event.key !== " ") return;
            event.preventDefault();
            event.stopPropagation();
            activate();
          }
        : undefined,
      onMouseEnter: (event) => {
        interaction?.onHover?.(item);
        tooltip.show(item, event);
      },
      onMouseLeave: () => {
        interaction?.onLeave?.(item);
        tooltip.hide();
      },
    };
  };
}
