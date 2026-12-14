/**
 * The changes between two versions of a board. `diffBoards` gives the changes, and `applyChanges` applies them to a board.
 *
 * - `applyChanges(a, diffBoards(a, b))` gives a board equal to `b`.
 * - A change names shapes by id, so the changes of an old version can apply to a newer version. A change that does not fit gives a problem.
 * - A proposal is a set of changes against a version. A person keeps or drops each change, and `applyChanges` applies the kept ones.
 */

import { err, ok, type Result } from "@mark1russell7/optional";
import { isRecord } from "@mark1russell7/optional/read";
import { canonicalJson } from "@mark1russell7/rigor-generators";
import { emptyBoard, type Board, type BoardLayer, type BoardProblem, type BoardShape } from "./document.ts";
import { linkProblems, problemText, readBoard } from "./read.ts";

/** A change of a board. */
export type BoardChange =
  /** A new shape at the place `index` of the paint order. */
  | { readonly op: "add"; readonly shape: BoardShape; readonly index: number }
  /** The removal of a shape. */
  | { readonly op: "remove"; readonly id: string }
  /** A new value of a shape, with the same id. */
  | { readonly op: "update"; readonly shape: BoardShape }
  /** A new paint order. A shape that `ids` does not name keeps its order, after the named shapes. */
  | { readonly op: "order"; readonly ids: readonly string[] }
  /** A new title. */
  | { readonly op: "title"; readonly title: string }
  /** New layers. */
  | { readonly op: "layers"; readonly layers: readonly BoardLayer[] };

const same = (a: unknown, b: unknown): boolean => canonicalJson(a) === canonicalJson(b);

/** This function gives the changes from the board `a` to the board `b`: title, layers, removals, updates, additions, then the order. */
export function diffBoards(a: Board, b: Board): readonly BoardChange[] {
  const changes: BoardChange[] = [];
  if (a.title !== b.title) changes.push({ op: "title", title: b.title });
  if (!same(a.layers, b.layers)) changes.push({ op: "layers", layers: b.layers });
  const before = new Map(a.shapes.map((s) => [s.id, s]));
  const after = new Set(b.shapes.map((s) => s.id));
  for (const s of a.shapes) if (!after.has(s.id)) changes.push({ op: "remove", id: s.id });
  for (const s of b.shapes) {
    const old = before.get(s.id);
    if (old && !same(old, s)) changes.push({ op: "update", shape: s });
  }
  b.shapes.forEach((s, index) => {
    if (!before.has(s.id)) changes.push({ op: "add", shape: s, index });
  });
  const kept = a.shapes.filter((s) => after.has(s.id)).map((s) => s.id);
  const keptAfter = b.shapes.filter((s) => before.has(s.id)).map((s) => s.id);
  if (!same(kept, keptAfter)) changes.push({ op: "order", ids: b.shapes.map((s) => s.id) });
  return changes;
}

function applyOne(board: Board, change: BoardChange, i: number): Board | BoardProblem {
  const at = (problem: string): BoardProblem => ({ path: ["changes", i], problem });
  const has = (id: string): boolean => board.shapes.some((s) => s.id === id);
  switch (change.op) {
    case "title":
      return { ...board, title: change.title };
    case "layers":
      return { ...board, layers: change.layers };
    case "remove":
      return has(change.id) ? { ...board, shapes: board.shapes.filter((s) => s.id !== change.id) } : at(`removes the unknown shape ${change.id}`);
    case "update":
      return has(change.shape.id) ? { ...board, shapes: board.shapes.map((s) => (s.id === change.shape.id ? change.shape : s)) } : at(`updates the unknown shape ${change.shape.id}`);
    case "add": {
      if (has(change.shape.id)) return at(`adds the shape ${change.shape.id}, which exists`);
      const shapes = [...board.shapes];
      shapes.splice(Math.max(0, Math.min(change.index, shapes.length)), 0, change.shape);
      return { ...board, shapes };
    }
    case "order": {
      const place = new Map(change.ids.map((id, n) => [id, n]));
      const rank = (s: BoardShape, n: number): number => place.get(s.id) ?? change.ids.length + n;
      const shapes = board.shapes.map((s, n) => ({ s, r: rank(s, n) })).sort((x, y) => x.r - y.r).map((x) => x.s);
      return { ...board, shapes };
    }
  }
}

/** This function applies the changes in order, then checks the links. It gives the new board, or the problems. */
export function applyChanges(board: Board, changes: readonly BoardChange[]): Result<Board, readonly BoardProblem[]> {
  let next = board;
  for (const [i, change] of changes.entries()) {
    const step = applyOne(next, change, i);
    if ("problem" in step) return err([step]);
    next = step;
  }
  const links = linkProblems(next);
  return links.length > 0 ? err(links) : ok(next);
}

/** This function gives the words of a change for a person, for example `added a note` or `moved a box`. */
export function changeText(change: BoardChange, before: Board): string {
  const a = (shape: BoardShape | undefined): string => {
    if (!shape) return "a shape";
    // The words of a kind are the last part of its id: `systems/data-store` gives `data store`.
    const id = shape.kind === "box" ? shape.block : shape.kind === "arrow" ? shape.link : undefined;
    const words = id === undefined ? "" : ` (${id.slice(id.indexOf("/") + 1).replaceAll("-", " ")})`;
    return shape.kind === "arrow" ? `an arrow${words}` : shape.kind === "box" && words ? `a block${words}` : `a ${shape.kind}`;
  };
  const old = (id: string): BoardShape | undefined => before.shapes.find((s) => s.id === id);
  switch (change.op) {
    case "title":
      return `renamed the board to ${change.title}`;
    case "layers":
      return "changed the layers";
    case "remove":
      return `removed ${a(old(change.id))}`;
    case "add":
      return `added ${a(change.shape)}`;
    case "order":
      return "changed the order of the shapes";
    case "update": {
      const was = old(change.shape.id);
      const moved = was && "rect" in was && "rect" in change.shape && (was.rect.x !== change.shape.rect.x || was.rect.y !== change.shape.rect.y);
      return `${moved ? "moved" : "changed"} ${a(change.shape)}`;
    }
  }
}

/** The ops of a board change, in a fixed order. */
export const BOARD_CHANGE_OPS: readonly BoardChange["op"][] = ["add", "remove", "update", "order", "title", "layers"];

/**
 * This function tells if a value has the form of a board change: a record with a known `op` and the fields of that op.
 * It does not check a shape or a layer. `applyChanges` and `readBoard` check them.
 */
export function isBoardChange(value: unknown): value is BoardChange {
  if (!isRecord(value)) return false;
  switch (value["op"]) {
    case "add":
      return isRecord(value["shape"]) && Number.isSafeInteger(value["index"]);
    case "update":
      return isRecord(value["shape"]);
    case "remove":
      return typeof value["id"] === "string";
    case "order": {
      const ids = value["ids"];
      return Array.isArray(ids) && ids.every((id) => typeof id === "string");
    }
    case "title":
      return typeof value["title"] === "string";
    case "layers":
      return Array.isArray(value["layers"]);
    default:
      return false;
  }
}

/** The title of the board before its first version. A board needs a title, so the empty board has this one. */
export const EMPTY_BOARD_TITLE = "Board";

/** The change algebra of a board: the form of `ChangeAlgebra<Board, BoardChange, BoardProblem>` of the entry `/versions` of `@mark1russell7/coeval`. */
export interface BoardChanges {
  readonly empty: () => Board;
  readonly diff: (before: Board, after: Board) => readonly BoardChange[];
  readonly apply: (board: Board, changes: readonly BoardChange[]) => Result<Board, readonly BoardProblem[]>;
  readonly read: (value: unknown) => Result<Board, readonly BoardProblem[]>;
  readonly changeText: (change: BoardChange, before: Board) => string;
  readonly problemText: (problem: BoardProblem) => string;
  readonly isChange: (value: unknown) => value is BoardChange;
}

/**
 * The change algebra of a board, as a plain object. A host of versions and proposals takes it, for example the entry `/versions` of `@mark1russell7/coeval`.
 *
 * - `empty` gives the board before version 1. Version 1 holds the changes from it, so they give the title.
 * - `apply(a, diff(a, b))` gives a board equal to `b`.
 */
export const boardChanges: BoardChanges = /* @__PURE__ */ Object.freeze({
  empty: () => emptyBoard(EMPTY_BOARD_TITLE),
  diff: diffBoards,
  apply: applyChanges,
  read: readBoard,
  changeText,
  problemText,
  isChange: isBoardChange,
});
