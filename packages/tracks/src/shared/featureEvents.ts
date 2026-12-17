import { useFeatureDetails, useInteraction, useTooltip } from "@weng-lab/genomebrowser";
import { useCallback, useLayoutEffect, useRef, type MouseEvent, type SVGProps } from "react";

export type FeatureEventProps = Pick<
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

export type FeatureEvents<Item> = (
  item: Item,
  buttonLabel?: string,
  visible?: boolean,
) => FeatureEventProps;

/**
 * Also used by renderers that delegate hit testing to one SVG group. A click goes to the
 * track's `interaction.onClick`, else to `openDetails`, else to the host's feature details
 * when the module shows the clicked item there.
 */
export function useFeatureActions<Item, Config>(openDetails?: (item: Item) => void) {
  const interaction = useInteraction<Item>();
  const tooltip = useTooltip<Item, Config>();
  const details = useFeatureDetails<Item>();
  return {
    click: interaction?.onClick ?? openDetails ?? details?.show,
    hideTooltip: tooltip.hide,
    enter(item: Item, event: MouseEvent<SVGElement>) {
      interaction?.onHover?.(item);
      tooltip.show(item, event);
    },
    leave(item: Item) {
      interaction?.onLeave?.(item);
      tooltip.hide();
    },
  };
}

/**
 * Supplying a button label opts a clickable feature into keyboard activation.
 * Use visible=false for overscan and omit the label for pointer-only targets.
 */
export function useFeatureEvents<Item, Config>({
  openDetails,
  cursor = "auto",
}: {
  openDetails?: (item: Item) => void;
  cursor?: "auto" | "inherit";
} = {}): FeatureEvents<Item> {
  const actions = useFeatureActions<Item, Config>(openDetails);
  // Memoized hit targets can keep their handlers across pans. Read the latest
  // committed callbacks at event time, but update the cursor when clickability changes.
  const current = useRef(actions);
  useLayoutEffect(() => {
    current.current = actions;
  });
  const clickable = Boolean(actions.click);

  return useCallback(
    (item, buttonLabel, visible = true) => {
      const props: FeatureEventProps = {
        onMouseEnter: (event) => current.current.enter(item, event),
        onMouseLeave: () => current.current.leave(item),
      };
      if (clickable) {
        const activate = () => {
          if (buttonLabel !== undefined) current.current.hideTooltip();
          current.current.click?.(item);
        };
        props.onClick = activate;
        if (visible && buttonLabel !== undefined) {
          props.role = "button";
          props["aria-label"] = buttonLabel;
          props.tabIndex = 0;
          props.onKeyDown = (event) => {
            if (event.key !== "Enter" && event.key !== " ") return;
            event.preventDefault();
            event.stopPropagation();
            activate();
          };
        }
      }
      if (cursor === "auto") props.style = { cursor: clickable ? "pointer" : "default" };
      return props;
    },
    [clickable, cursor],
  );
}
