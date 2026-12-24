/**
 * The add of a shape on a side of a box, as a typed change. An editor shows a ghost on each side of a selected box, and a press on it makes this add.
 *
 * - `ghostRect` is the place rule: the new shape has the size of the box, on its axis, one gap past the side. It does not cover a shape of the picture.
 * - `ghostAdd` gives the changes of the add: the new shape and an arrow to it. `applyChanges` applies them.
 * - The functions are pure. The ids of the new shapes come from the host.
 */

import { shapesOverlap, type Rect } from "@mark1russell7/layout-contract";
import { boxOf, visibleShapes } from "./catalog-geometry.ts";
import type { BoardChange } from "./change.ts";
import { BOARD_LIMITS, type ArrowShape, type Board, type BoardShape } from "./document.ts";

/** A side of a box. */
export type GhostSide = "up" | "right" | "down" | "left";

/** The sides of a box, clockwise from the top. */
export const GHOST_SIDES: readonly GhostSide[] = ["up", "right", "down", "left"];

/** The limits of the place rule. */
export const GHOST_LIMITS = {
  /** The space between the box and the new shape, in units of the board. */
  gap: 64,
  /** The most places that `ghostRect` tries. */
  tries: 50,
} as const;

/** The unit step of each side. The y axis points down. */
const STEP: Readonly<Record<GhostSide, { readonly x: number; readonly y: number }>> = {
  up: { x: 0, y: -1 },
  right: { x: 1, y: 0 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
};

/** This function rounds a coordinate to two digits after the point. */
const round = (value: number): number => Math.round(value * 100) / 100;

/** This function tells if two rectangles overlap. Rectangles that only touch do not overlap. */
const overlaps = (a: Rect, b: Rect): boolean => shapesOverlap({ id: "a", ...a }, { id: "b", ...b }, 0);

/** This function tells if the corner of a rectangle is in the range of a coordinate. */
const inRange = (rect: Rect): boolean => Math.abs(rect.x) <= BOARD_LIMITS.coordinate && Math.abs(rect.y) <= BOARD_LIMITS.coordinate;

/**
 * This function gives the rectangle of a new shape on a side of `rect`. The rectangle has the size of `rect` and is `GHOST_LIMITS.gap` past the side.
 *
 * - A place that covers a shape moves on in the same direction, one shape and one gap at a time, until it is clear.
 * - An arrow and a shape of a hidden layer do not block a place. A shape that `skip` names does not block it.
 * - The function gives `null` when no place is clear after `GHOST_LIMITS.tries` places. It also gives `null` for a place past the range of a coordinate.
 */
export function ghostRect(board: Board, rect: Rect, side: GhostSide, skip: ReadonlySet<string> = new Set()): Rect | null {
  const solid = visibleShapes(board).flatMap((shape) => {
    const box = skip.has(shape.id) ? undefined : boxOf(shape);
    return box === undefined ? [] : [box];
  });
  const dx = STEP[side].x * (rect.w + GHOST_LIMITS.gap);
  const dy = STEP[side].y * (rect.h + GHOST_LIMITS.gap);
  for (let i = 1; i <= GHOST_LIMITS.tries; i += 1) {
    const next = { x: round(rect.x + dx * i), y: round(rect.y + dy * i), w: rect.w, h: rect.h };
    if (!inRange(next)) return null;
    if (!solid.some((box) => overlaps(box, next))) return next;
  }
  return null;
}

/** The ids and the layer of the two new shapes of an add. */
export interface GhostAddIds {
  /** The id of the new box or note. */
  readonly box: string;
  /** The id of the new arrow. */
  readonly arrow: string;
  /** The id of the layer of the two shapes. */
  readonly layer: string;
}

/**
 * This function gives the changes that add a shape on a side of the shape `id`. An arrow goes from that shape to the new one.
 *
 * - The new shape has the kind, the outline and the color of the shape `id`, and no text. The block kind does not go to the new shape.
 * - The list is empty when `id` is not a box or a note, and when the side has no clear place.
 */
export function ghostAdd(board: Board, id: string, side: GhostSide, ids: GhostAddIds): readonly BoardChange[] {
  const shape = board.shapes.find((s) => s.id === id);
  if (shape === undefined || (shape.kind !== "box" && shape.kind !== "note")) return [];
  const rect = ghostRect(board, shape.rect, side, new Set([id]));
  if (rect === null) return [];
  const added: BoardShape =
    shape.kind === "box"
      ? { id: ids.box, layer: ids.layer, kind: "box", rect, outline: shape.outline }
      : { id: ids.box, layer: ids.layer, kind: "note", rect, color: shape.color, text: "" };
  const arrow: ArrowShape = { id: ids.arrow, layer: ids.layer, kind: "arrow", from: { shape: id }, to: { shape: ids.box }, head: "arrow" };
  return [
    { op: "add", shape: added, index: board.shapes.length },
    { op: "add", shape: arrow, index: board.shapes.length + 1 },
  ];
}
