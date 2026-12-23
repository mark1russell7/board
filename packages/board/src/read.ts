/**
 * The reader and the checks of a board document. `readBoard` gives a clean board from an unknown value, or each problem with its path.
 *
 * - A clean board has only the known fields, so a reader drops each unknown field.
 * - A text keeps its spaces and its line breaks. A title has no space at its two ends.
 * - The checks of the whole board: unique ids, a known layer for each shape, and a known shape for each arrow end.
 * - An arrow end cannot be an arrow.
 * - `readChanges` reads a list of changes with the same rules for each shape and each layer.
 * - With catalogs, the checks also cover the blocks and the links (`blockProblems`). Without catalogs, a kind id has only a check of its form.
 * - With the option `files`, the check of the host also covers the file references (`fileProblems`). Without it, a file has only a check of its form.
 */

import { err, ok, type Result } from "@mark1russell7/optional";
import { isRecord, type Fields } from "@mark1russell7/optional/read";
import type { Point, Rect } from "@mark1russell7/layout-contract";
import { blockProblems, KIND_ID, type BlockCatalog } from "./blocks.ts";
import { BOARD_CHANGE_OPS, type BoardChange } from "./change.ts";
import { fileProblems, type FileCheck } from "./files.ts";
import {
  ARROW_HEADS, BOARD_FORMAT, BOARD_ID, BOARD_LIMITS, BOX_OUTLINES, FILE_ID, NOTE_COLORS, SHAPE_KINDS, TEXT_SIZES,
  type ArrowEnd, type Board, type BoardFile, type BoardLayer, type BoardProblem, type BoardShape,
} from "./document.ts";

/** The most problems that `readBoard` gives. A board with more problems gives the first ones. */
export const PROBLEMS_MAX = 20;

type Path = readonly (string | number)[];

class Problems {
  readonly list: BoardProblem[] = [];
  add(path: Path, problem: string): undefined {
    if (this.list.length < PROBLEMS_MAX) this.list.push({ path, problem });
    return undefined;
  }
}

const fieldsOf = (value: unknown, path: Path, out: Problems): Fields | undefined => (isRecord(value) ? value : out.add(path, "is not a record"));

function textField(f: Fields, key: string, path: Path, out: Problems, max: number, required: boolean): string | undefined {
  const value = f[key];
  if (value === undefined) return required ? out.add([...path, key], "is missing") : undefined;
  if (typeof value !== "string") return out.add([...path, key], "is not a text");
  if (value.length > max) return out.add([...path, key], `has more than ${max} characters`);
  return value;
}

const ID_PROBLEM = "is not an id: 1 to 40 letters, digits, - or _";

function idField(f: Fields, key: string, path: Path, out: Problems): string | undefined {
  return idOf(f[key], [...path, key], out);
}

function idOf(value: unknown, path: Path, out: Problems): string | undefined {
  return typeof value === "string" && BOARD_ID.test(value) ? value : out.add(path, ID_PROBLEM);
}

/** This function reads a title: a text with no space at its two ends, and not empty. */
function titleField(f: Fields, path: Path, out: Problems): string | undefined {
  const title = textField(f, "title", path, out, BOARD_LIMITS.title, true)?.trim();
  return title === "" ? out.add([...path, "title"], "is empty") : title;
}

function kindField(f: Fields, key: string, path: Path, out: Problems): string | undefined {
  const value = f[key];
  if (value === undefined) return undefined;
  return typeof value === "string" && KIND_ID.test(value) ? value : out.add([...path, key], "is not a kind id: <catalog>/<kind>");
}

function oneOf<T extends string>(f: Fields, key: string, values: readonly T[], path: Path, out: Problems, fallback?: T): T | undefined {
  const value = f[key];
  if (value === undefined && fallback !== undefined) return fallback;
  if (typeof value === "string" && (values as readonly string[]).includes(value)) return value as T;
  return out.add([...path, key], `is not one of ${values.join(", ")}`);
}

function coordinate(value: unknown, path: Path, out: Problems): number | undefined {
  if (typeof value !== "number" || !Number.isFinite(value)) return out.add(path, "is not a finite number");
  if (Math.abs(value) > BOARD_LIMITS.coordinate) return out.add(path, `is past ${BOARD_LIMITS.coordinate}`);
  return value;
}

function pointOf(value: unknown, path: Path, out: Problems): Point | undefined {
  const f = fieldsOf(value, path, out);
  if (!f) return undefined;
  const x = coordinate(f["x"], [...path, "x"], out);
  const y = coordinate(f["y"], [...path, "y"], out);
  return x === undefined || y === undefined ? undefined : { x, y };
}

function size(value: unknown, path: Path, out: Problems): number | undefined {
  if (typeof value !== "number" || !Number.isFinite(value)) return out.add(path, "is not a finite number");
  if (value < BOARD_LIMITS.sizeMin || value > BOARD_LIMITS.sizeMax) return out.add(path, `is not from ${BOARD_LIMITS.sizeMin} to ${BOARD_LIMITS.sizeMax}`);
  return value;
}

function rectOf(value: unknown, path: Path, out: Problems): Rect | undefined {
  // Each field is read before the return, so one read gives each bad field.
  const at = pointOf(value, path, out);
  if (!isRecord(value)) return undefined;
  const w = size(value["w"], [...path, "w"], out);
  const h = size(value["h"], [...path, "h"], out);
  return !at || w === undefined || h === undefined ? undefined : { x: at.x, y: at.y, w, h };
}

function endOf(value: unknown, path: Path, out: Problems): ArrowEnd | undefined {
  const f = fieldsOf(value, path, out);
  if (!f) return undefined;
  if (f["shape"] !== undefined && f["at"] !== undefined) return out.add(path, "has a shape and a point: give one of them");
  if (f["shape"] !== undefined) {
    const shape = idField(f, "shape", path, out);
    return shape === undefined ? undefined : { shape };
  }
  const at = pointOf(f["at"], [...path, "at"], out);
  return at ? { at } : undefined;
}

function fileOf(value: unknown, path: Path, out: Problems): BoardFile | undefined {
  const f = fieldsOf(value, path, out);
  if (!f) return undefined;
  const id = f["$file"];
  const type = textField(f, "type", path, out, BOARD_LIMITS.fileText, false);
  const name = textField(f, "name", path, out, BOARD_LIMITS.fileText, false);
  if (typeof id !== "string" || !FILE_ID.test(id)) return out.add([...path, "$file"], "is not the id of a file: a SHA-256 in 64 lowercase hex characters");
  return { $file: id, ...(type ? { type } : {}), ...(name ? { name } : {}) };
}

function layerOf(value: unknown, path: Path, out: Problems): BoardLayer | undefined {
  const f = fieldsOf(value, path, out);
  if (!f) return undefined;
  const id = idField(f, "id", path, out);
  const name = textField(f, "name", path, out, BOARD_LIMITS.layerName, true);
  if (id === undefined || name === undefined) return undefined;
  return { id, name, ...(f["hidden"] === true ? { hidden: true } : {}), ...(f["locked"] === true ? { locked: true } : {}) };
}

function shapeOf(value: unknown, path: Path, out: Problems): BoardShape | undefined {
  const f = fieldsOf(value, path, out);
  if (!f) return undefined;
  const id = idField(f, "id", path, out);
  const layer = idField(f, "layer", path, out);
  const kind = oneOf(f, "kind", SHAPE_KINDS, path, out);
  if (id === undefined || layer === undefined || kind === undefined) return undefined;
  const max = BOARD_LIMITS.text;
  switch (kind) {
    case "box": {
      const rect = rectOf(f["rect"], [...path, "rect"], out);
      const outline = oneOf(f, "outline", BOX_OUTLINES, path, out, "rect");
      const text = textField(f, "text", path, out, max, false);
      const block = kindField(f, "block", path, out);
      if (!rect || !outline) return undefined;
      return { id, layer, kind, rect, outline, ...(text ? { text } : {}), ...(block ? { block } : {}) };
    }
    case "note": {
      const rect = rectOf(f["rect"], [...path, "rect"], out);
      const color = oneOf(f, "color", NOTE_COLORS, path, out, "yellow");
      const text = textField(f, "text", path, out, max, false) ?? "";
      if (!rect || !color) return undefined;
      return { id, layer, kind, rect, color, text };
    }
    case "text": {
      const at = pointOf(f["at"], [...path, "at"], out);
      const textSize = oneOf(f, "size", TEXT_SIZES, path, out, "medium");
      const text = textField(f, "text", path, out, max, true);
      if (!at || !textSize || text === undefined) return undefined;
      return { id, layer, kind, at, size: textSize, text };
    }
    case "arrow": {
      const from = endOf(f["from"], [...path, "from"], out);
      const to = endOf(f["to"], [...path, "to"], out);
      const head = oneOf(f, "head", ARROW_HEADS, path, out, "arrow");
      const text = textField(f, "text", path, out, max, false);
      const link = kindField(f, "link", path, out);
      if (!from || !to || !head) return undefined;
      return { id, layer, kind, from, to, head, ...(text ? { text } : {}), ...(link ? { link } : {}) };
    }
    case "image": {
      const rect = rectOf(f["rect"], [...path, "rect"], out);
      const file = fileOf(f["file"], [...path, "file"], out);
      const text = textField(f, "text", path, out, max, false);
      if (!rect || !file) return undefined;
      return { id, layer, kind, rect, file, ...(text ? { text } : {}) };
    }
  }
}

function listOf<T>(value: unknown, path: Path, out: Problems, max: number, item: (v: unknown, p: Path, o: Problems) => T | undefined): T[] {
  if (!Array.isArray(value)) return out.add(path, "is not a list") ?? [];
  if (value.length > max) return out.add(path, `has more than ${max} items`) ?? [];
  const items: T[] = [];
  value.forEach((v, i) => {
    const read = item(v, [...path, i], out);
    if (read !== undefined) items.push(read);
  });
  return items;
}

/** This function gives the problems of the links of a board: duplicate ids, unknown layers and bad arrow ends. */
export function linkProblems(board: Board): readonly BoardProblem[] {
  const out = new Problems();
  const layers = new Set<string>();
  board.layers.forEach((l, i) => {
    if (layers.has(l.id)) out.add(["layers", i, "id"], `repeats the layer id ${l.id}`);
    layers.add(l.id);
  });
  if (board.layers.length === 0) out.add(["layers"], "is empty: a board has one layer at least");
  const kinds = new Map<string, string>();
  board.shapes.forEach((s, i) => {
    if (kinds.has(s.id)) out.add(["shapes", i, "id"], `repeats the shape id ${s.id}`);
    kinds.set(s.id, s.kind);
    if (!layers.has(s.layer)) out.add(["shapes", i, "layer"], `names the unknown layer ${s.layer}`);
  });
  board.shapes.forEach((s, i) => {
    if (s.kind !== "arrow") return;
    for (const side of ["from", "to"] as const) {
      const end = s[side];
      if (!("shape" in end)) continue;
      const kind = kinds.get(end.shape);
      if (kind === undefined) out.add(["shapes", i, side, "shape"], `names the unknown shape ${end.shape}`);
      else if (kind === "arrow") out.add(["shapes", i, side, "shape"], "names an arrow: an arrow joins shapes that are not arrows");
    }
    if ("shape" in s.from && "shape" in s.to && s.from.shape === s.to.shape) out.add(["shapes", i], "joins a shape to itself");
  });
  return out.list;
}

/** The options of `readBoard`. */
export interface ReadBoardOptions {
  /** The catalogs of the blocks that the host knows. With them, the reader refuses an unknown kind and a link that its kind does not permit. */
  readonly catalogs?: readonly BlockCatalog[] | undefined;
  /** The check of the file references, for example `findMediaRefs` of `@procedures/media`. With it, a board has the same check as each other document type. */
  readonly files?: FileCheck | undefined;
}

/** This function gives a clean board from an unknown value, or the problems of the value. */
export function readBoard(value: unknown, options: ReadBoardOptions = {}): Result<Board, readonly BoardProblem[]> {
  const out = new Problems();
  const f = fieldsOf(value, [], out);
  if (!f) return err(out.list);
  if (f["format"] !== BOARD_FORMAT) out.add(["format"], `is not ${BOARD_FORMAT}`);
  const title = titleField(f, [], out);
  const layers = listOf(f["layers"], ["layers"], out, BOARD_LIMITS.layers, layerOf);
  const shapes = listOf(f["shapes"], ["shapes"], out, BOARD_LIMITS.shapes, shapeOf);
  if (out.list.length > 0 || title === undefined) return err(out.list);
  const board: Board = { format: BOARD_FORMAT, title, layers, shapes };
  const links = linkProblems(board);
  if (links.length > 0) return err(links);
  const blocks = options.catalogs ? blockProblems(board, options.catalogs) : [];
  const problems = options.files ? [...blocks, ...fileProblems(board, options.files)] : blocks;
  return problems.length > 0 ? err(problems.slice(0, PROBLEMS_MAX)) : ok(board);
}

/** The most changes that `readChanges` reads without the option `max`. The changes between two full boards are not more. */
export const CHANGES_MAX: number = 2 * BOARD_LIMITS.shapes + 3;

/** The options of `readChanges`. */
export interface ReadChangesOptions {
  /** The most changes in the list. The default is `CHANGES_MAX`. */
  readonly max?: number | undefined;
}

function changeOf(value: unknown, path: Path, out: Problems): BoardChange | undefined {
  const f = fieldsOf(value, path, out);
  if (!f) return undefined;
  const op = oneOf(f, "op", BOARD_CHANGE_OPS, path, out);
  switch (op) {
    case undefined:
      return undefined;
    case "add": {
      const shape = shapeOf(f["shape"], [...path, "shape"], out);
      const index = f["index"];
      if (typeof index !== "number" || !Number.isSafeInteger(index) || index < 0) return out.add([...path, "index"], "is not a whole number from 0");
      return shape && { op, shape, index };
    }
    case "update": {
      const shape = shapeOf(f["shape"], [...path, "shape"], out);
      return shape && { op, shape };
    }
    case "remove": {
      const id = idField(f, "id", path, out);
      return id === undefined ? undefined : { op, id };
    }
    case "order": {
      const ids = listOf(f["ids"], [...path, "ids"], out, BOARD_LIMITS.shapes, idOf);
      return { op, ids };
    }
    case "title": {
      const title = titleField(f, path, out);
      return title === undefined ? undefined : { op, title };
    }
    case "layers":
      return { op, layers: listOf(f["layers"], [...path, "layers"], out, BOARD_LIMITS.layers, layerOf) };
  }
}

/**
 * This function gives a clean list of changes from an unknown value, or the problems of each bad change.
 *
 * - The path of a problem starts with `changes` and the place of the change, for example `changes[2].shape.rect.w`.
 * - A shape and a layer have the rules of `readBoard`. An unknown field goes, and a missing optional field gets its default.
 * - It does not know the board. `applyChanges` finds a change that does not fit its board.
 */
export function readChanges(value: unknown, options: ReadChangesOptions = {}): Result<readonly BoardChange[], readonly BoardProblem[]> {
  const out = new Problems();
  const changes = listOf(value, ["changes"], out, options.max ?? CHANGES_MAX, changeOf);
  return out.list.length > 0 ? err(out.list) : ok(changes);
}

/** This function gives the words of a problem, for example `shapes[3].rect.w is not a finite number`. */
export function problemText(p: BoardProblem): string {
  const path = p.path.map((k, i) => (typeof k === "number" ? `[${k}]` : i === 0 ? k : `.${k}`)).join("");
  return path === "" ? `The board ${p.problem}` : `${path} ${p.problem}`;
}
