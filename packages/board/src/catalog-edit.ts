/**
 * The edits of the board component as typed changes: move, resize, text, color, order, layers, arrows and removal.
 * The functions are pure. They use no DOM, and they do not change a board: the host applies each change with `applyChanges`.
 */

import type { Point, Rect } from "@mark1russell7/layout-contract";
import { arrowsOf, BOARD_LIMITS, isShapeEnd, type ArrowEnd, type Board, type BoardShape, type NoteColor } from "./document.ts";
import type { BoardChange } from "./changes.ts";
import { visibleShapes, type Scene } from "./catalog-geometry.ts";

/** A corner of a box, a note or an image. A person drags it to resize the shape. */
export type Corner = "nw" | "ne" | "sw" | "se";

/** The corners, from the top left to the bottom right. */
export const CORNERS: readonly Corner[] = ["nw", "ne", "sw", "se"];

/** The smallest width and height that a resize gives, in units of the board. A smaller shape keeps its size as its limit. */
export const RESIZE_MIN = 24;

const clamp = (value: number, min: number, max: number): number => Math.max(min, Math.min(max, value));

const shifted = (value: number, by: number): number => clamp(value + Math.round(by), -BOARD_LIMITS.coordinate, BOARD_LIMITS.coordinate);

/** This function gives the shape at a new place. The step is in whole units of the board. An arrow follows its ends, so it stays the same. */
export function movedShape(shape: BoardShape, dx: number, dy: number): BoardShape {
  switch (shape.kind) {
    case "box":
    case "note":
    case "image":
      return { ...shape, rect: { ...shape.rect, x: shifted(shape.rect.x, dx), y: shifted(shape.rect.y, dy) } };
    case "text":
      return { ...shape, at: { x: shifted(shape.at.x, dx), y: shifted(shape.at.y, dy) } };
    case "arrow":
      return shape;
  }
}

/** This function gives a rectangle after a drag of one corner. The opposite corner stays at its place, and the size keeps its limits. */
export function resizedRect(rect: Rect, corner: Corner, dx: number, dy: number): Rect {
  const west = corner === "nw" || corner === "sw";
  const north = corner === "nw" || corner === "ne";
  const w = clamp(rect.w + Math.round(west ? -dx : dx), Math.min(RESIZE_MIN, rect.w), BOARD_LIMITS.sizeMax);
  const h = clamp(rect.h + Math.round(north ? -dy : dy), Math.min(RESIZE_MIN, rect.h), BOARD_LIMITS.sizeMax);
  return { x: west ? rect.x + rect.w - w : rect.x, y: north ? rect.y + rect.h - h : rect.y, w, h };
}

/** This function gives a box, a note or an image after a drag of one corner. A text and an arrow have no corners, so they stay the same. */
export function resizedShape(shape: BoardShape, corner: Corner, dx: number, dy: number): BoardShape {
  return shape.kind === "box" || shape.kind === "note" || shape.kind === "image" ? { ...shape, rect: resizedRect(shape.rect, corner, dx, dy) } : shape;
}

/** This function gives the changes that remove a shape. Each arrow that ends at the shape goes first, so no step leaves a loose arrow. */
export function removalOf(board: Board, id: string): readonly BoardChange[] {
  return [...arrowsOf(board, id).map((arrow): BoardChange => ({ op: "remove", id: arrow.id })), { op: "remove", id }];
}

/** This function gives the changes for a new text of a shape. A free text with only spaces has nothing to show, so the changes remove it. */
export function textChanges(board: Board, shape: BoardShape, text: string): readonly BoardChange[] {
  if (shape.kind === "text" && text.trim() === "") return removalOf(board, shape.id);
  if (shape.kind === "text" || shape.kind === "note" || text !== "") return [{ op: "update", shape: { ...shape, text } }];
  const { text: _old, ...rest } = shape;
  return [{ op: "update", shape: rest }];
}

/** This function gives the change for a new color of a note. Only a note has a color. */
export function colorChanges(shape: BoardShape, color: NoteColor): readonly BoardChange[] {
  return shape.kind === "note" && shape.color !== color ? [{ op: "update", shape: { ...shape, color } }] : [];
}

/** A step of a shape in the paint order. */
export type OrderStep = "front" | "forward" | "backward" | "back";

/** This function gives the change for a step of a shape in the paint order. One step goes past the next shape that a person sees. */
export function orderChanges(board: Board, id: string, step: OrderStep): readonly BoardChange[] {
  const ids = board.shapes.map((shape) => shape.id);
  const at = ids.indexOf(id);
  if (at < 0) return [];
  const seen = new Set(visibleShapes(board).map((shape) => shape.id));
  const next = (by: 1 | -1): number => {
    let i = at + by;
    while (i >= 0 && i < ids.length && !seen.has(ids[i]!)) i += by;
    return i >= 0 && i < ids.length ? i : at;
  };
  const to = step === "front" ? ids.length - 1 : step === "back" ? 0 : next(step === "forward" ? 1 : -1);
  if (to === at) return [];
  ids.splice(at, 1);
  ids.splice(to, 0, id);
  return [{ op: "order", ids }];
}

/**
 * This function gives the changes that move a layer one step to the front (`1`) or to the back (`-1`). The last layer is the front layer.
 * The shapes of the two layers that change places also change their paint order. The other shapes keep their places.
 */
export function layerChanges(board: Board, id: string, by: 1 | -1): readonly BoardChange[] {
  const at = board.layers.findIndex((layer) => layer.id === id);
  const low = Math.min(at, at + by);
  if (at < 0 || low < 0 || low + 1 >= board.layers.length) return [];
  const layers = [...board.layers];
  const [back, front] = [layers[low + 1]!, layers[low]!];
  layers.splice(low, 2, back, front);
  const ids = board.shapes.map((shape) => shape.id);
  const both = [back.id, front.id].flatMap((layer) => board.shapes.filter((shape) => shape.layer === layer).map((shape) => shape.id));
  let n = 0;
  const order = board.shapes.map((shape) => (shape.layer === back.id || shape.layer === front.id ? both[n++]! : shape.id));
  const same = order.every((shape, i) => shape === ids[i]);
  return [{ op: "layers", layers }, ...(same ? [] : [{ op: "order", ids: order } as const])];
}

/** This function gives the id of the top shape at a point, or `undefined`. An arrow does not count, because it cannot be an end of an arrow. */
export function shapeAt(scene: Scene, point: Point): string | undefined {
  for (const shape of scene.shapes.toReversed()) {
    const box = scene.boxes.get(shape.id);
    if (box !== undefined && point.x >= box.x && point.x <= box.x + box.w && point.y >= box.y && point.y <= box.y + box.h) return shape.id;
  }
  return undefined;
}

/** This function tells if an arrow between the two ends is an arrow of a shape to itself. A board refuses such an arrow. */
export const joinsItself = (from: ArrowEnd, to: ArrowEnd): boolean => isShapeEnd(from) && isShapeEnd(to) && from.shape === to.shape;
