/**
 * The viewport of the board component: the part of the board that the picture shows, and the maths of zoom and pan.
 *
 * - A frame is a rectangle in units of the board. A size is the size of the picture on the screen, in CSS pixels.
 * - The picture shows the whole frame in its center, as the default `preserveAspectRatio` of SVG does.
 * - Each function is pure. A zoom and a pan keep the ratio of the frame, so the picture keeps its height.
 */

import type { Point, Rect } from "@mark1russell7/layout-contract";

/** The size of the picture on the screen, in CSS pixels. */
export interface ScreenSize {
  readonly w: number;
  readonly h: number;
}

/** The limits of the zoom, in units of the board for one CSS pixel: from 8 times larger to 20 times smaller. */
export const UNIT_LIMITS: Readonly<{ min: number; max: number }> = { min: 1 / 8, max: 20 };

/** The factor of one zoom step of a button or a key. */
export const ZOOM_STEP = 1.25;

/** The part of the picture that one pan step of a button or a key moves. */
export const PAN_STEP = 0.2;

/** This function gives the units of the board for one CSS pixel. A picture with no size, for example a hidden one, has one unit. */
export function unitOf(frame: Rect, size: ScreenSize): number {
  return size.w <= 0 || size.h <= 0 ? 1 : Math.max(frame.w / size.w, frame.h / size.h);
}

/** This function gives the point of the board at a point of the picture. The point of the picture starts at its top left corner. */
export function toBoard(at: Point, frame: Rect, size: ScreenSize): Point {
  const unit = unitOf(frame, size);
  return { x: frame.x + frame.w / 2 + (at.x - size.w / 2) * unit, y: frame.y + frame.h / 2 + (at.y - size.h / 2) * unit };
}

/** This function gives the point of the picture for a point of the board. It is the inverse of `toBoard`. */
export function toScreen(point: Point, frame: Rect, size: ScreenSize): Point {
  const unit = unitOf(frame, size);
  return { x: size.w / 2 + (point.x - frame.x - frame.w / 2) / unit, y: size.h / 2 + (point.y - frame.y - frame.h / 2) / unit };
}

/** This function gives the frame with a new unit, where the point `anchor` of the board is at the point `at` of the picture. */
export function frameAt(frame: Rect, size: ScreenSize, anchor: Point, at: Point, unit: number): Rect {
  const old = unitOf(frame, size);
  // A fitted frame of a very large board can be past the limit. Then a zoom goes only back to the limit.
  const next = Math.max(Math.min(UNIT_LIMITS.min, old), Math.min(Math.max(UNIT_LIMITS.max, old), unit));
  const w = (frame.w * next) / old;
  const h = (frame.h * next) / old;
  return { x: anchor.x - (at.x - size.w / 2) * next - w / 2, y: anchor.y - (at.y - size.h / 2) * next - h / 2, w, h };
}

/** This function zooms around a point of the picture. A factor larger than 1 makes the shapes larger. */
export function zoomed(frame: Rect, size: ScreenSize, at: Point, factor: number): Rect {
  return frameAt(frame, size, toBoard(at, frame, size), at, unitOf(frame, size) / factor);
}

/** This function moves the shapes on the screen by a step in CSS pixels. */
export function panned(frame: Rect, size: ScreenSize, dx: number, dy: number): Rect {
  const unit = unitOf(frame, size);
  return { ...frame, x: frame.x - dx * unit, y: frame.y - dy * unit };
}
