/**
 * The undo and redo of the changes of a person on a board. The inverse of a change comes from the change algebra: `diffBoards` from the board
 * after the change to the board before it.
 *
 * - The host keeps the document, so an undo is a set of new changes. The host applies and stores them as each other change.
 * - An other person can change the board at the same time. Thus an undo touches only the shapes of its own step.
 * - A step whose shapes have a newer value does not apply. The history drops it, so an undo does not remove the work of an other person.
 */

import { applyChanges, diffBoards, type BoardChange } from "./changes.ts";
import type { Board, BoardShape } from "./document.ts";
import { readBoard } from "./read.ts";
import { lockedShapes } from "./catalog-geometry.ts";

/** The most steps that the history keeps. The oldest step goes first. */
export const HISTORY_MAX = 100;

/** One step of a person: its changes, the inverse changes, and the board before and after it. */
interface Step {
  readonly changes: readonly BoardChange[];
  readonly inverse: readonly BoardChange[];
  readonly before: Board;
  readonly after: Board;
}

/**
 * This function gives the changes from the board `after` back to the board `before`, in an order where each single change gives a valid board.
 * A shape comes back before the arrows that end at it, and each index counts only the shapes that are already back.
 */
export function inverseChanges(before: Board, after: Board): readonly BoardChange[] {
  const changes = diffBoards(after, before);
  const added = changes.flatMap((change) => (change.op === "add" ? [change.shape] : []));
  const present = new Set(after.shapes.map((shape) => shape.id));
  const place = (shape: BoardShape): BoardChange => {
    let index = 0;
    for (const other of before.shapes) {
      if (other.id === shape.id) break;
      if (present.has(other.id)) index += 1;
    }
    present.add(shape.id);
    return { op: "add", shape, index };
  };
  return [
    ...changes.filter((change) => change.op !== "add" && change.op !== "order"),
    ...added.filter((shape) => shape.kind !== "arrow").map(place),
    ...added.filter((shape) => shape.kind === "arrow").map(place),
    ...changes.filter((change) => change.op === "order"),
  ];
}

/** This function tells if the shapes and the layers that a step touches have the values of the board `expected`. */
function fits(board: Board, expected: Board, step: Step): boolean {
  const ids = new Set(step.changes.flatMap((change) => (change.op === "add" || change.op === "update" ? [change.shape.id] : change.op === "remove" ? [change.id] : [])));
  const layers = step.changes.some((change) => change.op === "layers");
  const locked = lockedShapes(board);
  if ([...ids].some((id) => locked.has(id))) return false;
  const part = (of: Board): Board => ({ ...of, title: "Board", layers: layers ? of.layers : [], shapes: of.shapes.filter((shape) => ids.has(shape.id)) });
  // The order of the shapes does not count here: an other person can put a shape between them.
  return diffBoards(part(board), part(expected)).every((change) => change.op === "order");
}

/** The history of the changes of one person on one board. */
export interface BoardHistory {
  /** This function records a step. A new step removes the steps that a redo gives. */
  record(before: Board, after: Board, changes: readonly BoardChange[]): void;
  /** This function gives the changes of an undo on the current board, or `undefined` when the last step does not apply. */
  undo(board: Board): readonly BoardChange[] | undefined;
  /** This function gives the changes of a redo on the current board, or `undefined` when the step does not apply. */
  redo(board: Board): readonly BoardChange[] | undefined;
  /** This function gives the count of the steps of an undo and of a redo. */
  counts(): { readonly undo: number; readonly redo: number };
}

/** This function makes an empty history. */
export function boardHistory(): BoardHistory {
  const done: Step[] = [];
  const undone: Step[] = [];
  const take = (from: Step[], to: Step[], board: Board, side: "undo" | "redo"): readonly BoardChange[] | undefined => {
    const step = from.pop();
    if (step === undefined) return undefined;
    const changes = side === "undo" ? step.inverse : step.changes;
    if (!fits(board, side === "undo" ? step.after : step.before, step)) return undefined;
    const next = applyChanges(board, changes);
    if (next.tag === "err" || readBoard(next.value).tag === "err") return undefined;
    to.push(step);
    return changes;
  };
  return {
    record(before, after, changes) {
      done.push({ changes, inverse: inverseChanges(before, after), before, after });
      if (done.length > HISTORY_MAX) done.shift();
      undone.length = 0;
    },
    undo: (board) => take(done, undone, board, "undo"),
    redo: (board) => take(undone, done, board, "redo"),
    counts: () => ({ undo: done.length, redo: undone.length }),
  };
}
