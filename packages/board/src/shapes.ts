/**
 * The entry `/shapes`: the rectangles, the arrow lines and the visible layers of a board, for each renderer and each editor.
 *
 * - The functions are pure and use no DOM. A page, a server and a command draw the same board with the same numbers.
 * - A text shape has no size in the document. A `TextMetric` gives the estimate of its box, and a renderer gives its own metric.
 * - An arrow stops at the outline of its shape: a rectangle, an ellipse or a diamond.
 */

import type { Point, Rect } from "@mark1russell7/layout-contract";
import { isShapeEnd, type ArrowEnd, type ArrowShape, type Board, type BoardShape, type BoxOutline, type TextShape, type TextSize } from "./document.ts";

export type { Point, Rect } from "@mark1russell7/layout-contract";

/** The sizes that give the box of a text with no font table. Each field that is not `font` is a multiple of the font size. */
export interface TextMetric {
  /** The font size of each size of a text shape, in units of the board. */
  readonly font: Readonly<Record<TextSize, number>>;
  readonly lineHeight: number;
  /** The width of one character. It is a guess. */
  readonly charWidth: number;
  /** The smallest width of a text. An empty text has it, so a person can still press it. */
  readonly minWidth: number;
}

/** The metric of the board component of this package. */
export const TEXT_METRIC: TextMetric = { font: { small: 12, medium: 16, large: 24, title: 36 }, lineHeight: 1.25, charWidth: 0.6, minWidth: 0.6 };

/** A shape that is not an arrow. It has a rectangle of its own. */
export type SolidShape = Exclude<BoardShape, ArrowShape>;

/** The line of an arrow: its two points. */
export interface ArrowLine {
  readonly from: Point;
  readonly to: Point;
}

/** This function rounds a coordinate to two digits after the point. Each move and each add of an editor gives this form. */
export const roundCoordinate = (value: number): number => Math.round(value * 100) / 100;

/** This function gives the rectangle that a text shape needs, as an estimate from the count of its characters and its lines. */
export function textRect(shape: TextShape, metric: TextMetric = TEXT_METRIC): Rect {
  const font = metric.font[shape.size];
  const lines = shape.text.split("\n");
  const longest = Math.max(...lines.map((line) => line.length));
  return { x: shape.at.x, y: shape.at.y, w: Math.max(font * metric.minWidth, longest * font * metric.charWidth), h: lines.length * font * metric.lineHeight };
}

/** This function gives the rectangle of a shape that is not an arrow. */
export const solidRect = (shape: SolidShape, metric: TextMetric = TEXT_METRIC): Rect => (shape.kind === "text" ? textRect(shape, metric) : shape.rect);

/** This function gives the middle of a rectangle. */
export const centerOf = (rect: Rect): Point => ({ x: rect.x + rect.w / 2, y: rect.y + rect.h / 2 });

/** This function gives the outline where an arrow stops: the outline of a box, and a rectangle for each other shape. */
export const outlineOf = (shape: BoardShape): BoxOutline => (shape.kind === "box" ? shape.outline : "rect");

/**
 * This function gives the point on the border of a shape, on the ray from its middle through a point.
 * The middle itself gives no direction, so it gives the middle. A box with round corners has the border of a rectangle.
 */
export function borderPoint(rect: Rect, outline: BoxOutline, toward: Point): Point {
  const center = centerOf(rect);
  const dx = toward.x - center.x;
  const dy = toward.y - center.y;
  if (dx === 0 && dy === 0) return center;
  const a = rect.w / 2;
  const b = rect.h / 2;
  let t: number;
  if (outline === "ellipse") t = 1 / Math.hypot(dx / a, dy / b);
  else if (outline === "diamond") t = 1 / (Math.abs(dx) / a + Math.abs(dy) / b);
  else t = Math.min(dx === 0 ? Infinity : a / Math.abs(dx), dy === 0 ? Infinity : b / Math.abs(dy));
  return { x: center.x + dx * t, y: center.y + dy * t };
}

type FindShape = (id: string) => BoardShape | undefined;

/** This function gives the line of an arrow with a search of its shapes. A caller with many arrows gives an index. */
function lineWith(find: FindShape, arrow: ArrowShape, metric: TextMetric): ArrowLine | null {
  const partOf = (end: ArrowEnd): { readonly at: Point; readonly clip: (other: Point) => Point } | null => {
    if (!isShapeEnd(end)) return { at: end.at, clip: () => end.at };
    const shape = find(end.shape);
    if (shape === undefined || shape.kind === "arrow") return null;
    const rect = solidRect(shape, metric);
    return { at: centerOf(rect), clip: (other) => borderPoint(rect, outlineOf(shape), other) };
  };
  const from = partOf(arrow.from);
  const to = partOf(arrow.to);
  return from === null || to === null ? null : { from: from.clip(to.at), to: to.clip(from.at) };
}

function rectWith(find: FindShape, shape: BoardShape, metric: TextMetric): Rect | null {
  if (shape.kind !== "arrow") return solidRect(shape, metric);
  const line = lineWith(find, shape, metric);
  if (line === null) return null;
  const { from, to } = line;
  return { x: Math.min(from.x, to.x), y: Math.min(from.y, to.y), w: Math.abs(to.x - from.x), h: Math.abs(to.y - from.y) };
}

const finderOf = (board: Board): FindShape => (id) => board.shapes.find((shape) => shape.id === id);

/** This function gives the shape of an end of an arrow. A free end, or a shape that the board does not have, gives `undefined`. */
export const endShape = (board: Board, end: ArrowEnd): BoardShape | undefined => (isShapeEnd(end) ? finderOf(board)(end.shape) : undefined);

/** This function gives the line of an arrow: each end is on the border of its shape, or at its free point. A missing shape gives `null`. */
export const arrowLine = (board: Board, arrow: ArrowShape, metric: TextMetric = TEXT_METRIC): ArrowLine | null => lineWith(finderOf(board), arrow, metric);

/** This function gives the rectangle around a shape. An arrow with a missing shape gives `null`. */
export const shapeRect = (board: Board, shape: BoardShape, metric: TextMetric = TEXT_METRIC): Rect | null => rectWith(finderOf(board), shape, metric);

/** This function gives the rectangle around the shapes of the visible layers. A board with no such shape gives `null`. */
export function boundsOf(board: Board, metric: TextMetric = TEXT_METRIC): Rect | null {
  const index = new Map(board.shapes.map((shape) => [shape.id, shape]));
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
  for (const shape of visibleShapes(board)) {
    const rect = rectWith((id) => index.get(id), shape, metric);
    if (rect === null) continue;
    left = Math.min(left, rect.x);
    top = Math.min(top, rect.y);
    right = Math.max(right, rect.x + rect.w);
    bottom = Math.max(bottom, rect.y + rect.h);
  }
  return left === Infinity ? null : { x: left, y: top, w: right - left, h: bottom - top };
}

/** This function gives the ids of the hidden layers and of the locked layers. */
export function layerSets(board: Board): { readonly hidden: ReadonlySet<string>; readonly locked: ReadonlySet<string> } {
  const idsOf = (flag: "hidden" | "locked"): ReadonlySet<string> => new Set(board.layers.filter((layer) => layer[flag] === true).map((layer) => layer.id));
  return { hidden: idsOf("hidden"), locked: idsOf("locked") };
}

/** This function gives the shapes of the layers that are not hidden, in the paint order: the last shape is on top. */
export function visibleShapes(board: Board): readonly BoardShape[] {
  const { hidden } = layerSets(board);
  return board.shapes.filter((shape) => !hidden.has(shape.layer));
}
