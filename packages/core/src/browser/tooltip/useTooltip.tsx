import { createElement, useEffect, useEffectEvent, useId, useRef } from "react";
import { useTrackRuntime } from "../../modules/trackRuntimeState";
import { useSvgPoint } from "../svg/useSvgPoint";
import { useRegistry, useTooltipStore } from "../state/browserContextState";
import { usePanDragStatus } from "../viewport/useBrowserPan";
import type { TrackRuntimeContext, TrackTooltipComponent } from "../../modules/types";
import type { MousePosition } from "./types";
import { useTooltipDismissal } from "./useTooltipDismissal";

export function useTooltip<Item, Config>() {
  const owner = useId();
  const showTooltip = useTooltipStore((state) => state.show);
  const hideTooltip = useTooltipStore((state) => state.hide);
  const panDragStatus = usePanDragStatus();
  const runtime = useTrackRuntime();
  const registry = useRegistry();
  const getSvgPoint = useSvgPoint();
  const frameRef = useRef<number | undefined>(undefined);

  const hide = () => {
    if (frameRef.current !== undefined) {
      cancelAnimationFrame(frameRef.current);
      frameRef.current = undefined;
    }
    hideTooltip(owner);
  };

  const show = (item: Item, position: MousePosition) => {
    if (panDragStatus()) {
      hide();
      return;
    }
    const context = runtime.getContext() as TrackRuntimeContext<Config>;
    const Tooltip = registry.get(context.type).tooltipComponent as
      | TrackTooltipComponent<Item, Config>
      | undefined;
    if (!Tooltip) {
      return;
    }

    const content = createElement(Tooltip, { item, context });
    const point = getSvgPoint(position.clientX, position.clientY);
    const anchor = point ?? { x: position.clientX, y: position.clientY };

    if (frameRef.current !== undefined) {
      cancelAnimationFrame(frameRef.current);
    }
    frameRef.current = requestAnimationFrame(() => {
      frameRef.current = undefined;
      if (panDragStatus()) {
        return hide();
      }
      showTooltip(owner, content, anchor);
    });
  };

  useTooltipDismissal(hide);
  const hideCurrent = useEffectEvent(hide);
  useEffect(() => () => hideCurrent(), [runtime]);

  return { hide, show };
}
