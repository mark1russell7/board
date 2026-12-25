/**
 * The geometry of the board component: the box of each shape, the route of each arrow and the frame of the picture.
 * The functions are pure. They use no DOM, so a test can start them in Node.
 * A hidden layer has no shape in the picture, and an arrow draws only when both ends are in the picture.
 */

import type { Point, Rect } from "@mark1russell7/layout-contract";
import { isShapeEnd, type ArrowEnd, type ArrowShape, type Board, type BoardShape, type BoxOutline, type TextSize } from "./document.ts";
import { borderPoint, centerOf, layerSets, outlineOf, solidRect, TEXT_METRIC, visibleShapes, type ArrowLine } from "./shapes.ts";

export { textRect as textBox, visibleShapes } from "./shapes.ts";

/** The font size of each size of a text shape, in units of the picture. */
export const TEXT_FONT: Readonly<Record<TextSize, number>> = TEXT_METRIC.font;

/** The line height of a text, as a multiple of its font size. */
export const LINE_HEIGHT: number = TEXT_METRIC.lineHeight;

/** The space around the shapes in the picture. */
export const FRAME_PADDING = 24;

/** The smallest size of the picture. An empty board has it. */
export const FRAME_MIN: Readonly<{ w: number; h: number }> = { w: 640, h: 400 };

/** This function gives the lines of a text. */
export const linesOf = (text: string | undefined): readonly string[] => (text === undefined || text === "" ? [] : text.split("\n"));

/** This function gives the box of a shape that is not an arrow. */
export const boxOf = (shape: BoardShape): Rect | undefined => (shape.kind === "arrow" ? undefined : solidRect(shape));

/** This function gives the ids of the shapes that an editor does not change: the shapes of the locked layers. */
export function lockedShapes(board: Board): ReadonlySet<string> {
  const { locked } = layerSets(board);
  return new Set(board.shapes.filter((shape) => locked.has(shape.layer)).map((shape) => shape.id));
}

/** This function gives the point where the segment from the center of a box to a point leaves its outline. A point in the box is the end itself. */
export function leaveBox(box: Rect, toward: Point, outline: BoxOutline = "rect"): Point {
  const center = centerOf(box);
  const border = borderPoint(box, outline, toward);
  const far = (point: Point): number => Math.hypot(point.x - center.x, point.y - center.y);
  return far(border) < far(toward) ? border : toward;
}

/** The route of an arrow: the two points of its line. */
export type ArrowRoute = ArrowLine;

/**
 * This function gives the route of an arrow among the boxes of the picture, or `undefined` when an end has no box in the picture.
 * An end stops at the outline of its box. A box that `outlines` does not name is a rectangle.
 */
export function routeOf(arrow: ArrowShape, boxes: ReadonlyMap<string, Rect>, outlines: ReadonlyMap<string, BoxOutline> = new Map()): ArrowRoute | undefined {
  const middle = (end: ArrowEnd): Point | undefined => {
    if (!isShapeEnd(end)) return end.at;
    const box = boxes.get(end.shape);
    return box && centerOf(box);
  };
  const a = middle(arrow.from);
  const b = middle(arrow.to);
  if (a === undefined || b === undefined) return undefined;
  const clip = (end: ArrowEnd, own: Point, other: Point): Point => {
    const box = isShapeEnd(end) ? boxes.get(end.shape) : undefined;
    return box === undefined || !isShapeEnd(end) ? own : leaveBox(box, other, outlines.get(end.shape));
  };
  return { from: clip(arrow.from, a, b), to: clip(arrow.to, b, a) };
}

/** This function gives the points of the head of an arrow at the end `to`: a triangle of `size` units. */
export function headPoints(route: ArrowRoute, size: number): readonly [Point, Point, Point] {
  const dx = route.to.x - route.from.x;
  const dy = route.to.y - route.from.y;
  const length = Math.hypot(dx, dy) || 1;
  const ux = dx / length;
  const uy = dy / length;
  const base = { x: route.to.x - ux * size, y: route.to.y - uy * size };
  return [route.to, { x: base.x - uy * size * 0.5, y: base.y + ux * size * 0.5 }, { x: base.x + uy * size * 0.5, y: base.y - ux * size * 0.5 }];
}

/** The picture of a board: the frame, the box of each shape that is not an arrow, and the route of each arrow. */
export interface Scene {
  /** The frame of the picture, in the units of the board. */
  readonly frame: Rect;
  /** The shapes that the picture draws, in the paint order. */
  readonly shapes: readonly BoardShape[];
  /** The box of each shape that is not an arrow. */
  readonly boxes: ReadonlyMap<string, Rect>;
  /** The outline of each box. An arrow stops at it. */
  readonly outlines: ReadonlyMap<string, BoxOutline>;
  /** The route of each arrow that the picture draws. */
  readonly routes: ReadonlyMap<string, ArrowRoute>;
}

/** This function makes the picture of a board. The frame holds each shape with a space around it. */
export function sceneOf(board: Board): Scene {
  const shapes = visibleShapes(board);
  const boxes = new Map<string, Rect>();
  const outlines = new Map<string, BoxOutline>();
  for (const shape of shapes) {
    const box = boxOf(shape);
    if (box === undefined) continue;
    boxes.set(shape.id, box);
    outlines.set(shape.id, outlineOf(shape));
  }
  const routes = new Map<string, ArrowRoute>();
  const points: Point[] = [];
  for (const box of boxes.values()) points.push({ x: box.x, y: box.y }, { x: box.x + box.w, y: box.y + box.h });
  for (const shape of shapes) {
    if (shape.kind !== "arrow") continue;
    const route = routeOf(shape, boxes, outlines);
    if (route === undefined) continue;
    routes.set(shape.id, route);
    points.push(route.from, route.to);
  }
  if (points.length === 0) return { frame: { x: 0, y: 0, ...FRAME_MIN }, shapes, boxes, outlines, routes };
  const left = Math.min(...points.map((p) => p.x)) - FRAME_PADDING;
  const top = Math.min(...points.map((p) => p.y)) - FRAME_PADDING;
  const right = Math.max(...points.map((p) => p.x)) + FRAME_PADDING;
  const bottom = Math.max(...points.map((p) => p.y)) + FRAME_PADDING;
  const w = Math.max(FRAME_MIN.w, right - left);
  const h = Math.max(FRAME_MIN.h, bottom - top);
  // A frame smaller than the minimum stays centered on the shapes.
  return { frame: { x: left - (w - (right - left)) / 2, y: top - (h - (bottom - top)) / 2, w, h }, shapes, boxes, outlines, routes };
}

/** This function gives the id of the first layer where an editor can add a shape: a layer that is not hidden and not locked. */
export function drawingLayer(board: Board): string | undefined {
  return board.layers.find((layer) => layer.hidden !== true && layer.locked !== true)?.id;
}

/** This function gives an id that no shape and no layer of the board has: `<prefix>-<n>` with the smallest `n` from 1. */
export function freshId(board: Board, prefix: string): string {
  const used = new Set<string>([...board.shapes.map((s) => s.id), ...board.layers.map((l) => l.id)]);
  let n = 1;
  while (used.has(`${prefix}-${n}`)) n += 1;
  return `${prefix}-${n}`;
}
