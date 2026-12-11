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

export function useFeatureEvents<Item, Config>(openDetails: (item: Item) => void) {
  const interaction = useInteraction<Item>();
  const tooltip = useTooltip<Item, Config>();

  return (item: Item, label: string, focusable: boolean): FeatureEvents => {
    const activate = () => {
      tooltip.hide();
      if (interaction?.onClick) {
        interaction.onClick(item);
      } else {
        openDetails(item);
      }
    };

    return {
      role: focusable ? "button" : undefined,
      "aria-label": focusable ? label : undefined,
      tabIndex: focusable ? 0 : undefined,
      style: { cursor: "pointer" },
      onClick: activate,
      onKeyDown: focusable
        ? (event) => {
            if (event.key !== "Enter" && event.key !== " ") {
              return;
            }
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
