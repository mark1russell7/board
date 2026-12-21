/**
 * The pointers of the board component: this module turns the pointer events of the picture into taps, drags and pinches.
 *
 * - The picture captures each pointer. Thus a drag goes on outside the picture, and a new drawing of a shape does not stop it.
 * - A small move is a tap. A longer move is a drag, and the host decides what the drag does.
 * - A second finger cancels the drag of the first finger and starts a pinch.
 * - Escape, a lost pointer and `cancel` stop a drag with no change.
 */

import type { Point } from "@mark1russell7/layout-contract";

/** The distance in CSS pixels that makes a drag: for a mouse or a pen, and for a finger. */
export const DRAG_THRESHOLD = { fine: 4, touch: 10 } as const;

/** A press of a pointer on the picture. */
export interface Press {
  /** The element at the pointer. */
  readonly target: EventTarget | null;
  /** The place of the pointer, in CSS pixels of the window. */
  readonly at: Point;
  /** The time of the press, in milliseconds. */
  readonly time: number;
  /** True: the press is of the middle button, which only pans. */
  readonly middle: boolean;
}

/** A drag of one pointer. The host makes it, and the pointers drive it. */
export interface Drag {
  move(at: Point): void;
  end(at: Point): void;
  cancel(): void;
}

/** A pinch of two pointers: their middle, and the ratio of their distance to the distance at the start. */
export interface Pinch {
  move(middle: Point, ratio: number): void;
  end(): void;
}

/** The part of the component that reacts to the pointers. */
export interface PointerHost {
  /** This function runs at each press, before a tap or a drag. */
  press(press: Press): void;
  tap(press: Press, at: Point): void;
  drag(press: Press): Drag;
  pinch(middle: Point): Pinch;
}

/** The part of a pointer event that this module reads. */
interface PointerFacts {
  readonly pointerId: number;
  readonly pointerType?: string;
  readonly button?: number;
  readonly clientX: number;
  readonly clientY: number;
  readonly timeStamp: number;
  readonly target: EventTarget | null;
  preventDefault(): void;
}

/** The pointers of one picture. */
export interface Pointers {
  /** This function stops the drag or the pinch with no change. It tells if there was one. */
  cancel(): boolean;
  /** This function tells if the click event comes from a press that this module already gave as a tap or a drag. */
  ownsClick(event: { readonly detail?: number }): boolean;
  /** This function removes the listeners. */
  destroy(): void;
}

const distance = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y);
const middleOf = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

/** This function listens to the pointers of a picture. */
export function pointersOf(stage: Element, host: PointerHost): Pointers {
  const page = stage.ownerDocument;
  const down = new Map<number, Point>();
  let press: (Press & { readonly threshold: number }) | undefined;
  let drag: Drag | undefined;
  let pinch: { readonly run: Pinch; readonly distance: number } | undefined;
  let released = false;

  const onEscape = (event: KeyboardEvent): void => {
    if (event.key !== "Escape" || !cancel()) return;
    // The key stops only the drag. The choice of the shape stays.
    event.preventDefault();
    event.stopPropagation();
  };
  const watchEscape = (on: boolean): void => (on ? page.addEventListener("keydown", onEscape, true) : page.removeEventListener("keydown", onEscape, true));

  function cancel(): boolean {
    const [oldDrag, oldPinch] = [drag, pinch];
    press = drag = pinch = undefined;
    watchEscape(false);
    oldDrag?.cancel();
    oldPinch?.run.end();
    return oldDrag !== undefined || oldPinch !== undefined;
  }

  const onDown = (event: PointerFacts): void => {
    const middle = event.button === 1;
    if ((event.button ?? 0) !== 0 && !middle) return;
    // A press of a pointer that is still down here lost its release.
    if (down.has(event.pointerId)) cancel();
    const at = { x: event.clientX, y: event.clientY };
    down.set(event.pointerId, at);
    released = false;
    try {
      stage.setPointerCapture?.(event.pointerId);
    } catch {
      // The browser refuses the capture of a pointer that is already gone. The events in the picture still arrive.
    }
    // The middle button starts the scroll mode of some browsers.
    if (middle) event.preventDefault();
    if (down.size === 1) {
      press = { target: event.target, at, time: event.timeStamp, middle, threshold: event.pointerType === "touch" ? DRAG_THRESHOLD.touch : DRAG_THRESHOLD.fine };
      host.press(press);
    } else if (down.size === 2) {
      cancel();
      const [a, b] = [...down.values()] as [Point, Point];
      pinch = { run: host.pinch(middleOf(a, b)), distance: Math.max(1, distance(a, b)) };
    }
    watchEscape(true);
  };

  const onMove = (event: PointerFacts): void => {
    if (!down.has(event.pointerId)) return;
    const at = { x: event.clientX, y: event.clientY };
    down.set(event.pointerId, at);
    if (pinch !== undefined) {
      const [a, b] = [...down.values()] as [Point, Point];
      pinch.run.move(middleOf(a, b), Math.max(1, distance(a, b)) / pinch.distance);
      return;
    }
    if (press === undefined) return;
    if (drag === undefined) {
      if (distance(press.at, at) < press.threshold) return;
      drag = host.drag(press);
    }
    drag.move(at);
  };

  const onUp = (event: PointerFacts): void => {
    if (!down.delete(event.pointerId)) return;
    released = true;
    const at = { x: event.clientX, y: event.clientY };
    const [oldPress, oldDrag, oldPinch] = [press, drag, pinch];
    press = drag = pinch = undefined;
    if (down.size === 0) watchEscape(false);
    if (oldPinch !== undefined) oldPinch.run.end();
    else if (oldDrag !== undefined) oldDrag.end(at);
    else if (oldPress !== undefined && !oldPress.middle) host.tap(oldPress, at);
  };

  const onCancel = (event: PointerFacts): void => {
    if (down.delete(event.pointerId)) cancel();
  };

  const listeners = [["pointerdown", onDown], ["pointermove", onMove], ["pointerup", onUp], ["pointercancel", onCancel]] as const;
  for (const [type, listener] of listeners) stage.addEventListener(type, listener as unknown as EventListener);

  return {
    cancel,
    ownsClick(event) {
      // A click of a keyboard, of a screen reader or of a script has the detail 0, and it comes with no press.
      const owns = released && event.detail !== 0;
      released = false;
      return owns;
    },
    destroy() {
      cancel();
      down.clear();
      for (const [type, listener] of listeners) stage.removeEventListener(type, listener as unknown as EventListener);
    },
  };
}
