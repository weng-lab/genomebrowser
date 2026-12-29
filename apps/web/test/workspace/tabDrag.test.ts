// Where a dragged tab drops depends on layout jsdom cannot measure, so this checks the choice
// on the geometry that once broke: tabs of different widths, the shown one wide.
import type { Active, ClientRect, DroppableContainer } from "@dnd-kit/core";
import { expect, it } from "vitest";
import { closestToPointer } from "../../shared/workspace/panels/tabDrag";

const rect = (left: number, width: number): ClientRect => ({
  left,
  width,
  right: left + width,
  top: 0,
  bottom: 32,
  height: 32,
});

// An icon-only tab, then the shown tab with its title and close button.
const strip = {
  active: { id: "shown" } as Active,
  droppableRects: new Map([
    ["icon", rect(0, 40)],
    ["shown", rect(42, 150)],
  ]),
  droppableContainers: [{ id: "icon" }, { id: "shown" }] as DroppableContainer[],
};

it("drops the wide shown tab, held against the strip's start, on the icon-only tab under the pointer", () => {
  // Held at the start, the dragged tab's center (75) is still nearer its own place (117)
  // than the icon-only tab's (20).
  const drop = closestToPointer({
    ...strip,
    collisionRect: rect(0, 150),
    pointerCoordinates: { x: 30, y: 16 },
  });
  expect(drop[0]?.id).toBe("icon");
});

it("keeps the shown tab in place while the pointer stays over it", () => {
  const drop = closestToPointer({
    ...strip,
    collisionRect: rect(20, 150),
    pointerCoordinates: { x: 120, y: 16 },
  });
  expect(drop[0]?.id).toBe("shown");
});

it("keeps the shown tab in place when it's picked up near its start, by its icon", () => {
  // The icon-only tab's center (20) is nearer the pointer than the shown tab's own (117).
  const drop = closestToPointer({
    ...strip,
    collisionRect: rect(46, 150),
    pointerCoordinates: { x: 50, y: 16 },
  });
  expect(drop[0]?.id).toBe("shown");
});

it("drops on the nearest tab when the pointer is past the end of the strip", () => {
  const drop = closestToPointer({
    ...strip,
    collisionRect: rect(100, 150),
    pointerCoordinates: { x: 260, y: 16 },
  });
  expect(drop[0]?.id).toBe("shown");
});
