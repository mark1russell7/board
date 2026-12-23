/**
 * The board document: shapes, arrows, text, sticky notes, images and layers, as plain data.
 *
 * - The order of `shapes` is the paint order: a later shape is on top.
 * - A shape is in one layer. A hidden layer hides its shapes. A locked layer refuses edits of its shapes in an editor.
 * - An arrow joins two ends. An end is a shape, or a free point. The route of an arrow is not data: a renderer makes it.
 * - The y axis points down, as in `@mark1russell7/layout-contract`.
 * - This module names no topic and has no I/O.
 */

import type { Point, Rect } from "@mark1russell7/layout-contract";

/** The format of a board document. A reader refuses a different format. */
export const BOARD_FORMAT = "board/1";

/** The format of an id of a shape or a layer: 1 to 40 letters, digits, `-` or `_`. */
export const BOARD_ID: RegExp = /^[A-Za-z0-9_-]{1,40}$/;

/** The limits of a board. A check refuses a board over a limit. */
export const BOARD_LIMITS = {
  /** The most characters of a title. */
  title: 120,
  /** The most shapes of a board, arrows included. */
  shapes: 2000,
  /** The most layers of a board. */
  layers: 20,
  /** The most characters of a layer name. */
  layerName: 60,
  /** The most characters of the text of one shape. */
  text: 2000,
  /** The most characters of the media type and of the name of a file. */
  fileText: 255,
  /** The largest absolute value of a coordinate. */
  coordinate: 1_000_000,
  /** The smallest width or height of a box, a note or an image. */
  sizeMin: 4,
  /** The largest width or height of a box, a note or an image. */
  sizeMax: 100_000,
} as const;

/** The colors of a sticky note. A renderer maps each name to the colors of its theme. */
export type NoteColor = "yellow" | "pink" | "blue" | "green" | "orange" | "purple";
export const NOTE_COLORS: readonly NoteColor[] = ["yellow", "pink", "blue", "green", "orange", "purple"];

/** The sizes of a text shape. A renderer maps each name to a font size. */
export type TextSize = "small" | "medium" | "large" | "title";
export const TEXT_SIZES: readonly TextSize[] = ["small", "medium", "large", "title"];

/** The outlines of a box. */
export type BoxOutline = "rect" | "rounded" | "ellipse" | "diamond";
export const BOX_OUTLINES: readonly BoxOutline[] = ["rect", "rounded", "ellipse", "diamond"];

/** The heads of an arrow at its end `to`. */
export type ArrowHead = "arrow" | "none" | "dot";
export const ARROW_HEADS: readonly ArrowHead[] = ["arrow", "none", "dot"];

/** A layer of a board. */
export interface BoardLayer {
  readonly id: string;
  readonly name: string;
  /** True: a renderer does not show the shapes of the layer. */
  readonly hidden?: boolean;
  /** True: an editor refuses to move or change the shapes of the layer. */
  readonly locked?: boolean;
}

/** The fields of each shape. */
interface ShapeBase {
  readonly id: string;
  /** The id of the layer of the shape. */
  readonly layer: string;
}

/** A box with an optional label. */
export interface BoxShape extends ShapeBase {
  readonly kind: "box";
  readonly rect: Rect;
  readonly outline: BoxOutline;
  readonly text?: string;
  /** The kind id of a block of a catalog (`BlockKind`), for example `systems/agent`. A box with no kind is a plain box. */
  readonly block?: string;
}

/** A sticky note: a colored square with text. */
export interface NoteShape extends ShapeBase {
  readonly kind: "note";
  readonly rect: Rect;
  readonly color: NoteColor;
  readonly text: string;
}

/** A free text. `at` is the top-left corner of its first line. */
export interface TextShape extends ShapeBase {
  readonly kind: "text";
  readonly at: Point;
  readonly size: TextSize;
  readonly text: string;
}

/** An end of an arrow: a shape that is not an arrow, or a free point. */
export type ArrowEnd = { readonly shape: string } | { readonly at: Point };

/** An arrow from one end to an other end, with an optional label. */
export interface ArrowShape extends ShapeBase {
  readonly kind: "arrow";
  readonly from: ArrowEnd;
  readonly to: ArrowEnd;
  readonly head: ArrowHead;
  readonly text?: string;
  /** The kind id of a link of a catalog (`LinkKind`), for example `systems/call`. An arrow with no kind is a plain arrow. */
  readonly link?: string;
}

/**
 * A stored file in a board: the reference value of the media documents of `@procedures/media`.
 * The board holds no byte of the file. A reader gets the bytes with the rights of the board, for example with `media.ref.read`.
 */
export type BoardFile = {
  /** The id of the file: the SHA-256 of its bytes, in 64 lowercase hex characters. */
  readonly $file: string;
  /** The media type of the file, in lowercase, for example `image/png`. */
  readonly type?: string;
  /** The name of the file, for a person. */
  readonly name?: string;
};

/** The format of the id of a file. */
export const FILE_ID: RegExp = /^[0-9a-f]{64}$/;

/** An image: a stored file in a rectangle. The picture keeps the ratio of the image inside the rectangle. */
export interface ImageShape extends ShapeBase {
  readonly kind: "image";
  readonly rect: Rect;
  readonly file: BoardFile;
  /** The words of the image, for a person who does not see it. */
  readonly text?: string;
}

/** A shape of a board. */
export type BoardShape = BoxShape | NoteShape | TextShape | ArrowShape | ImageShape;

/** The kinds of a shape. */
export type ShapeKind = BoardShape["kind"];
export const SHAPE_KINDS: readonly ShapeKind[] = ["box", "note", "text", "arrow", "image"];

/** A board document. */
export interface Board {
  readonly format: typeof BOARD_FORMAT;
  readonly title: string;
  readonly layers: readonly BoardLayer[];
  readonly shapes: readonly BoardShape[];
}

/** A problem of a board: the path of the bad field and the words of the problem. */
export interface BoardProblem {
  readonly path: readonly (string | number)[];
  readonly problem: string;
}

/** The id of the layer of a new board. */
export const FIRST_LAYER = "main";

/** This function gives a new board with one layer and no shapes. */
export function emptyBoard(title: string): Board {
  return { format: BOARD_FORMAT, title, layers: [{ id: FIRST_LAYER, name: "Main" }], shapes: [] };
}

/** This function gives true when the end is a shape. */
export function isShapeEnd(end: ArrowEnd): end is { readonly shape: string } {
  return "shape" in end;
}

/** This function gives the arrows that have the shape as an end. */
export function arrowsOf(board: Board, shapeId: string): readonly ArrowShape[] {
  return board.shapes.filter((s): s is ArrowShape => s.kind === "arrow" && [s.from, s.to].some((e) => isShapeEnd(e) && e.shape === shapeId));
}

/** This function gives the board without the shapes and without each arrow that has one of them as an end. */
export function removeShapes(board: Board, ids: readonly string[]): Board {
  const gone = new Set(ids);
  for (const id of ids) for (const a of arrowsOf(board, id)) gone.add(a.id);
  return { ...board, shapes: board.shapes.filter((s) => !gone.has(s.id)) };
}
