import { closestCenter, pointerWithin } from "@dnd-kit/core";
import type { CollisionDetection } from "@dnd-kit/core";

/**
 * Drops a dragged tab on the tab under the pointer, or, between or beyond tabs, on the tab
 * whose center is nearest it. The dragged tab's own center would not do: tabs differ in width,
 * so the wide shown tab, held against the start of the strip, stays nearer its own place than
 * the icon-only tab before it. Nor would the nearest center alone: near the wide tab's edge,
 * its neighbor's center is nearer than its own.
 */
export const closestToPointer: CollisionDetection = (args) => {
  const pointer = args.pointerCoordinates;
  if (!pointer) {
    return closestCenter(args);
  }
  const under = pointerWithin(args);
  if (under.length > 0) {
    return under;
  }
  const { x, y } = pointer;
  return closestCenter({
    ...args,
    collisionRect: { left: x, right: x, top: y, bottom: y, width: 0, height: 0 },
  });
};
