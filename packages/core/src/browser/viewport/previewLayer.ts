import type { GenomicRegion } from "../../genome/region";
import type { DrawnTrack } from "../../modules/types";
import type { TrackResult } from "../data/trackDataController";

type LayerOptions = {
  content: SVGGElement;
  group: SVGGElement;
  shield: SVGRectElement;
  overlay: SVGGElement | null;
  track: DrawnTrack;
  drawing: Extract<TrackResult, { status: "ready" }>;
  retained: boolean;
  scale: number;
};

export type PreviewLayer = ReturnType<typeof createPreviewLayer>;

/**
 * A retained row is a drawing, never an input target. The shield catches new
 * pointers. Captured events and keyboard actions still need a guard on the
 * original group, including events dispatched to an already focused feature.
 */
function guard(content: SVGGElement) {
  const focused = content.ownerDocument.activeElement;
  if (focused && content.contains(focused)) {
    content
      .closest("[data-track-id]")
      ?.querySelector<SVGElement>("[data-track-drag-handle]")
      ?.focus({ preventScroll: true });
  }
  const targets = new Map<Element, string | null>();
  for (const element of content.querySelectorAll(
    '[tabindex], a[href], button, input, select, textarea, [focusable="true"]',
  )) {
    const previous = element.getAttribute("tabindex");
    if (previous === "-1") continue;
    targets.set(element, previous);
    element.setAttribute("tabindex", "-1");
  }
  const stop = (event: Event) => {
    event.stopPropagation();
    event.preventDefault();
  };
  const blocked = [
    "click",
    "dblclick",
    "keydown",
    "keyup",
    "pointerdown",
    "pointerup",
    "pointerover",
    "pointermove",
    "mouseover",
    "mousemove",
    "contextmenu",
  ];
  for (const type of blocked) content.addEventListener(type, stop, true);
  content.setAttribute("aria-hidden", "true");
  return () => {
    for (const type of blocked) content.removeEventListener(type, stop, true);
    for (const [element, previous] of targets) {
      if (element.getAttribute("tabindex") !== "-1") continue;
      if (previous === null) element.removeAttribute("tabindex");
      else element.setAttribute("tabindex", previous);
    }
    content.removeAttribute("aria-hidden");
  };
}

export function createPreviewLayer({
  content,
  group,
  shield,
  overlay,
  track,
  drawing,
  retained,
  scale,
}: LayerOptions) {
  let release: (() => void) | undefined;
  let replaced = false;
  let failed = false;
  function restore() {
    if (!release) return;
    release();
    release = undefined;
    shield.setAttribute("display", "none");
    group.setAttribute("display", "none");
    content.removeAttribute("display");
    overlay?.removeAttribute("display");
    replaced = false;
  }
  function paint(view: GenomicRegion, width: number, moving: boolean, requestPaint: () => void) {
    if (!moving && !retained) return restore();
    if (!release) {
      release = guard(content);
      shield.removeAttribute("display");
    }
    let replace = false;
    if (!failed && drawing.viewport?.paintPreview) {
      try {
        replace = drawing.viewport.paintPreview(group, {
          id: track.base.id,
          display: track.base.display,
          config: track.config,
          color: track.base.color,
          width,
          height: track.base.height,
          data: drawing.data,
          region: drawing.region,
          visibleRegion: view,
          requestPaint,
        });
      } catch (error) {
        // A bad custom preview must not interrupt navigation or other rows.
        failed = true;
        console.error("[genomebrowser] Track preview failed", track.base.id, error);
      }
    }
    if (replace === replaced) return;
    replaced = replace;
    if (replace) {
      group.removeAttribute("display");
      content.setAttribute("display", "none");
      overlay?.setAttribute("display", "none");
    } else {
      group.setAttribute("display", "none");
      content.removeAttribute("display");
      overlay?.removeAttribute("display");
    }
  }
  return {
    scale,
    paint,
    dispose() {
      restore();
      group.replaceChildren();
    },
  };
}
