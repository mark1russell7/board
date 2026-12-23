/**
 * The geometry of the board component: the box of each shape, the route of each arrow and the frame of the picture.
 * The functions are pure. They use no DOM, so a test can start them in Node.
 * A hidden layer has no shape in the picture, and an arrow draws only when both ends are in the picture.
 */

import type { Point, Rect } from "@mark1russell7/layout-contract";
import { isShapeEnd, type ArrowEnd, type ArrowShape, type Board, type BoardShape, type TextShape, type TextSize } from "./document.ts";

/** The font size of each size of a text shape, in units of the picture. */
export const TEXT_FONT: Readonly<Record<TextSize, number>> = { small: 12, medium: 16, large: 24, title: 36 };

/** The line height of a text, as a multiple of its font size. */
export const LINE_HEIGHT = 1.25;

/** The width of a character, as a multiple of the font size. A picture with no font table needs a guess. */
const CHAR_WIDTH = 0.6;

/** The space around the shapes in the picture. */
export const FRAME_PADDING = 24;

/** The smallest size of the picture. An empty board has it. */
export const FRAME_MIN: Readonly<{ w: number; h: number }> = { w: 640, h: 400 };

/** This function gives the lines of a text. */
export const linesOf = (text: string | undefined): readonly string[] => (text === undefined || text === "" ? [] : text.split("\n"));

/** This function gives the box that a text shape needs, as a guess from its font size. */
export function textBox(shape: TextShape): Rect {
  const font = TEXT_FONT[shape.size];
  const lines = linesOf(shape.text);
  const widest = Math.max(1, ...lines.map((line) => line.length));
  return { x: shape.at.x, y: shape.at.y, w: widest * font * CHAR_WIDTH, h: Math.max(1, lines.length) * font * LINE_HEIGHT };
}

/** This function gives the box of a shape that is not an arrow. */
export function boxOf(shape: BoardShape): Rect | undefined {
  switch (shape.kind) {
    case "box":
    case "note":
    case "image":
      return shape.rect;
    case "text":
      return textBox(shape);
    case "arrow":
      return undefined;
  }
}

/** This function gives the shapes that a renderer draws: the shapes of the layers that are not hidden, in their paint order. */
export function visibleShapes(board: Board): readonly BoardShape[] {
  const hidden = new Set(board.layers.filter((layer) => layer.hidden === true).map((layer) => layer.id));
  return board.shapes.filter((shape) => !hidden.has(shape.layer));
}

/** This function gives the ids of the shapes that an editor does not change: the shapes of the locked layers. */
export function lockedShapes(board: Board): ReadonlySet<string> {
  const locked = new Set(board.layers.filter((layer) => layer.locked === true).map((layer) => layer.id));
  return new Set(board.shapes.filter((shape) => locked.has(shape.layer)).map((shape) => shape.id));
}

/** This function gives the point where the segment from the center of a box to a point leaves the box. */
export function leaveBox(box: Rect, toward: Point): Point {
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;
  const dx = toward.x - cx;
  const dy = toward.y - cy;
  if (dx === 0 && dy === 0) return { x: cx, y: cy };
  const t = Math.min(1, dx === 0 ? Infinity : box.w / 2 / Math.abs(dx), dy === 0 ? Infinity : box.h / 2 / Math.abs(dy));
  return { x: cx + dx * t, y: cy + dy * t };
}

/** The route of an arrow: the two points of its line. */
export interface ArrowRoute {
  readonly from: Point;
  readonly to: Point;
}

/** This function gives the route of an arrow among the boxes of the picture, or `undefined` when an end has no box in the picture. */
export function routeOf(arrow: ArrowShape, boxes: ReadonlyMap<string, Rect>): ArrowRoute | undefined {
  const centerOf = (end: ArrowEnd): Point | undefined => {
    if (!isShapeEnd(end)) return end.at;
    const box = boxes.get(end.shape);
    return box === undefined ? undefined : { x: box.x + box.w / 2, y: box.y + box.h / 2 };
  };
  const a = centerOf(arrow.from);
  const b = centerOf(arrow.to);
  if (a === undefined || b === undefined) return undefined;
  const fromBox = isShapeEnd(arrow.from) ? boxes.get(arrow.from.shape) : undefined;
  const toBox = isShapeEnd(arrow.to) ? boxes.get(arrow.to.shape) : undefined;
  return { from: fromBox === undefined ? a : leaveBox(fromBox, b), to: toBox === undefined ? b : leaveBox(toBox, a) };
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
  /** The route of each arrow that the picture draws. */
  readonly routes: ReadonlyMap<string, ArrowRoute>;
}

/** This function makes the picture of a board. The frame holds each shape with a space around it. */
export function sceneOf(board: Board): Scene {
  const shapes = visibleShapes(board);
  const boxes = new Map<string, Rect>();
  for (const shape of shapes) {
    const box = boxOf(shape);
    if (box !== undefined) boxes.set(shape.id, box);
  }
  const routes = new Map<string, ArrowRoute>();
  const points: Point[] = [];
  for (const box of boxes.values()) points.push({ x: box.x, y: box.y }, { x: box.x + box.w, y: box.y + box.h });
  for (const shape of shapes) {
    if (shape.kind !== "arrow") continue;
    const route = routeOf(shape, boxes);
    if (route === undefined) continue;
    routes.set(shape.id, route);
    points.push(route.from, route.to);
  }
  if (points.length === 0) return { frame: { x: 0, y: 0, ...FRAME_MIN }, shapes, boxes, routes };
  const left = Math.min(...points.map((p) => p.x)) - FRAME_PADDING;
  const top = Math.min(...points.map((p) => p.y)) - FRAME_PADDING;
  const right = Math.max(...points.map((p) => p.x)) + FRAME_PADDING;
  const bottom = Math.max(...points.map((p) => p.y)) + FRAME_PADDING;
  const w = Math.max(FRAME_MIN.w, right - left);
  const h = Math.max(FRAME_MIN.h, bottom - top);
  // A frame smaller than the minimum stays centered on the shapes.
  return { frame: { x: left - (w - (right - left)) / 2, y: top - (h - (bottom - top)) / 2, w, h }, shapes, boxes, routes };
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
