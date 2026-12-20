import type { GenomicRegion } from "../../genome/region";
import { svgPoint } from "../../modules/utils/svg";
import type { ViewportCamera } from "./viewportCamera";

type Point = { x: number; y: number };
type Gesture = {
  view: GenomicRegion;
  x: number;
  distance: number;
  previousX: number;
  time: number;
  speed: number;
};

/** All navigation listeners belong to this SVG, including when the view has no loaded rows. */
export function listenToNavigation(svg: SVGSVGElement, camera: ViewportCamera) {
  const pointers = new Map<number, Point>();
  let gesture: Gesture | undefined;
  let dragging = false;
  let blockClick = false;
  const events = new AbortController();
  const { signal } = events;

  function position(event: MouseEvent) {
    const point = svgPoint(svg, event.clientX, event.clientY);
    return point && Number.isFinite(point.x) && Number.isFinite(point.y) ? point : null;
  }
  function center() {
    const [a, b] = pointers.values();
    return b
      ? { x: (a.x + b.x) / 2, distance: Math.max(2, Math.hypot(a.x - b.x, a.y - b.y)) }
      : { x: a.x, distance: 0 };
  }
  function rebase() {
    const { x, distance } = center();
    // A finger can lift or join before the last direct move has been painted.
    const view = camera.destination;
    gesture = { view, x, distance, previousX: x, time: performance.now(), speed: 0 };
  }
  function reset() {
    const ids = Array.from(pointers.keys());
    pointers.clear();
    dragging = false;
    gesture = undefined;
    for (const id of ids) if (svg.hasPointerCapture?.(id)) svg.releasePointerCapture(id);
  }

  svg.addEventListener(
    "wheel",
    (event) => {
      if (
        !camera.enabled ||
        pointers.size ||
        event.altKey ||
        event.metaKey ||
        event.defaultPrevented
      )
        return;
      const { deltaX, deltaY, deltaMode } = event;
      if (!Number.isFinite(deltaX) || !Number.isFinite(deltaY) || (!deltaX && !deltaY)) return;
      const point = position(event);
      if (!point) return;
      const anchor = camera.fraction(point.x);
      if (anchor <= 0 || anchor >= 1) return;
      const horizontal = Math.abs(deltaX) > Math.abs(deltaY);
      let units = deltaMode === 1 ? 16 : 1;
      if (deltaMode === 2) units = camera.width;
      else if (horizontal) {
        const end = svgPoint(svg, event.clientX + deltaX * units, event.clientY);
        if (!end || !Number.isFinite(end.x)) return;
        units = (end.x - point.x) / deltaX;
      }
      const exponent = Math.min(
        0.85,
        Math.max(-0.85, deltaY * units * (event.ctrlKey ? 0.008 : 0.0027)),
      );
      const view = camera.destination;
      const next = camera.projectView(
        view,
        horizontal ? 1 : Math.exp(exponent),
        anchor,
        horizontal ? -deltaX * units : 0,
      );
      event.preventDefault();
      if (next.start !== view.start || next.end !== view.end) camera.move(next, false);
    },
    { signal, passive: false },
  );

  svg.addEventListener(
    "pointerdown",
    (event) => {
      if (!camera.enabled || event.button !== 0 || event.defaultPrevented || pointers.size >= 2)
        return;
      if (
        event.target instanceof Element &&
        event.target.closest("[data-genomebrowser-selection-mode],[data-track-drag-handle]")
      )
        return;
      const p = position(event);
      if (!p || camera.fraction(p.x) <= 0 || camera.fraction(p.x) >= 1) return;
      if (!pointers.size) {
        blockClick = false;
        dragging = camera.isMoving();
        camera.hold();
      }
      pointers.set(event.pointerId, p);
      rebase();
      if (pointers.size > 1) dragging = true;
      if (dragging) capture();
    },
    { signal, capture: true },
  );
  function capture() {
    for (const id of pointers.keys()) {
      if (svg.hasPointerCapture?.(id)) continue;
      try {
        svg.setPointerCapture?.(id);
      } catch {
        camera.cancel();
        return;
      }
    }
  }
  function move(event: PointerEvent) {
    if (!gesture || !pointers.has(event.pointerId)) return;
    const p = position(event);
    if (!p) return;
    pointers.set(event.pointerId, p);
    const { x, distance } = center();
    const dx = x - gesture.x;
    if (!dragging && Math.abs(dx) < 5) return;
    if (!dragging) {
      dragging = true;
      capture();
      if (!gesture) return;
    }
    event.preventDefault();
    event.stopPropagation();
    blockClick = true;
    const now = performance.now();
    gesture.speed = distance
      ? 0
      : 0.55 * gesture.speed + (0.45 * (x - gesture.previousX)) / Math.max(5, now - gesture.time);
    gesture.previousX = x;
    gesture.time = now;
    camera.move(
      camera.projectView(
        gesture.view,
        distance ? gesture.distance / distance : 1,
        camera.fraction(gesture.x),
        dx,
      ),
      true,
    );
  }
  function finish(event: PointerEvent) {
    if (!gesture || !pointers.delete(event.pointerId)) return;
    if (event.type !== "pointerup") {
      camera.cancel();
      return;
    }
    if (pointers.size) {
      rebase();
      return;
    }
    const speed = performance.now() - gesture.time > 55 ? 0 : gesture.speed;
    if (dragging) event.stopPropagation();
    reset();
    camera.release(Math.abs(speed) < camera.width * 0.00018 ? 0 : speed);
  }

  // The first move can occur outside the SVG before the drag threshold.
  window.addEventListener("pointermove", move, { signal, capture: true, passive: false });
  window.addEventListener("pointerup", finish, { signal, capture: true });
  window.addEventListener("pointercancel", finish, { signal, capture: true });
  svg.addEventListener(
    "lostpointercapture",
    (event) => {
      if (event.target === svg) finish(event);
    },
    { signal },
  );
  svg.addEventListener(
    "click",
    (event) => {
      // Keyboard and assistive-technology clicks have no pointer click count.
      if (!camera.isMoving() && (!blockClick || event.detail === 0)) return;
      blockClick = false;
      event.preventDefault();
      event.stopPropagation();
    },
    { signal, capture: true },
  );
  window.addEventListener(
    "keydown",
    (event) => {
      if (event.key === "Escape") camera.cancel();
    },
    { signal },
  );
  window.addEventListener("blur", camera.cancel, { signal });
  return { reset, disconnect: () => events.abort() };
}
