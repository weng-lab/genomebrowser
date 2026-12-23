"use client";

import { MouseSensor, TouchSensor, useSensor, useSensors } from "@dnd-kit/core";

/**
 * Sensors for dragging items that are also buttons, such as tabs and list rows: a mouse press
 * drags once moved a few pixels, so a click still clicks, and a touch drags only after a long
 * press, so a swipe still scrolls. The right panel's tabs and Manage tracks' rows use them.
 */
export function useDragSensors() {
  return useSensors(
    useSensor(PrimaryButtonMouseSensor, mouseActivation),
    useSensor(TouchSensor, touchActivation),
  );
}

/** How far a press moves before it drags, in pixels, so a click that slips a little doesn't. */
export const dragDistance = 4;
const mouseActivation = { activationConstraint: { distance: dragDistance } };
const touchActivation = { activationConstraint: { delay: 250, tolerance: 5 } };

/**
 * Drags with the primary mouse button only. dnd-kit's own sensor drags with any but the right
 * button, so a middle-button drag would move a tab, then close it as its middle click.
 */
class PrimaryButtonMouseSensor extends MouseSensor {
  static activators = MouseSensor.activators.map(({ eventName, handler }) => ({
    eventName,
    handler: (...args: Parameters<typeof handler>) =>
      args[0].nativeEvent.button === 0 && handler(...args),
  }));
}
