import { useInteraction, useTooltip } from "@weng-lab/genomebrowser";
import { useRef, useState } from "react";
import type { MouseEvent } from "react";
import { clientXToTrackX } from "../coordinates";

type SignalHover<Item> = {
  x: number;
  tooltip: Item;
  /** Empty pixels can still show a tooltip without triggering a host data callback. */
  interaction?: Item;
};

/** Keep pointer state in the overlay so moving across pixels never redraws the plot. */
export function SignalHoverOverlay<Item, Config>({
  width,
  height,
  pointAt,
  itemOnLeave,
}: {
  width: number;
  height: number;
  pointAt: (x: number) => SignalHover<Item> | undefined;
  itemOnLeave?: (x: number | undefined) => Item;
}) {
  const [hoveredX, setHoveredX] = useState<number>();
  const current = useRef<SignalHover<Item> | undefined>(undefined);
  const interaction = useInteraction<Item>();
  const tooltip = useTooltip<Item, Config>();

  const move = (event: MouseEvent<SVGRectElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const next = pointAt(clientXToTrackX(event.clientX, box, width));
    const previous = current.current;
    if (next?.tooltip === previous?.tooltip) {
      return;
    }
    if (next?.interaction === undefined && previous?.interaction !== undefined) {
      interaction?.onLeave?.(previous.interaction);
    }
    current.current = next;
    setHoveredX(next?.x);
    if (next?.interaction !== undefined) {
      interaction?.onHover?.(next.interaction);
    }
    if (next) {
      tooltip.show(next.tooltip, event);
    } else {
      tooltip.hide();
    }
  };

  const leave = () => {
    const item = itemOnLeave ? itemOnLeave(hoveredX) : current.current?.interaction;
    if (item !== undefined) {
      interaction?.onLeave?.(item);
    }
    current.current = undefined;
    setHoveredX(undefined);
    tooltip.hide();
  };

  return (
    <>
      {hoveredX !== undefined && (
        <line
          x1={hoveredX}
          x2={hoveredX}
          y1={0}
          y2={height}
          stroke="#000000"
          strokeWidth={1}
          pointerEvents="none"
        />
      )}
      <rect
        width={width}
        height={height}
        fill="transparent"
        pointerEvents="all"
        onMouseMove={move}
        onMouseOut={leave}
      />
    </>
  );
}
