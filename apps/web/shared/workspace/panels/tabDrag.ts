import { closestCenter, type CollisionDetection } from "@dnd-kit/core";

/**
 * Drops a dragged tab on the tab whose center is nearest the pointer. The dragged tab's own
 * center would not do: tabs differ in width, so the wide shown tab, held against the start of
 * the strip, stays nearer its own place than the icon-only tab before it.
 */
export const closestToPointer: CollisionDetection = (args) => {
  const pointer = args.pointerCoordinates;
  if (!pointer) return closestCenter(args);
  const { x, y } = pointer;
  return closestCenter({
    ...args,
    collisionRect: { left: x, right: x, top: y, bottom: y, width: 0, height: 0 },
  });
};
