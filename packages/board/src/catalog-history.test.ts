import { random } from "@mark1russell7/rigor-generators";
import { describe, expect, it } from "vitest";
import { applyChanges, diffBoards, type BoardChange } from "./changes.ts";
import { colorChanges, layerChanges, movedShape, orderChanges, removalOf, textChanges } from "./catalog-edit.ts";
import { boardHistory, HISTORY_MAX, inverseChanges } from "./catalog-history.ts";
import { emptyBoard, type Board, type BoardShape } from "./document.ts";
import { readBoard } from "./read.ts";

const START: Board = {
  ...emptyBoard("Plan"),
  layers: [{ id: "back", name: "Back" }, { id: "front", name: "Front" }],
  shapes: [
    { id: "ab", layer: "back", kind: "arrow", from: { shape: "a" }, to: { shape: "b" }, head: "arrow" },
    { id: "a", layer: "back", kind: "box", rect: { x: 0, y: 0, w: 100, h: 50 }, outline: "rect", text: "A" },
    { id: "b", layer: "front", kind: "note", rect: { x: 200, y: 0, w: 100, h: 100 }, color: "pink", text: "B" },
    { id: "bt", layer: "front", kind: "arrow", from: { shape: "b" }, to: { shape: "t" }, head: "dot" },
    { id: "t", layer: "back", kind: "text", at: { x: 0, y: 200 }, size: "small", text: "T" },
  ],
};

/** This function applies the changes one by one and checks each board, as a host that stores each event. */
const step = (board: Board, changes: readonly BoardChange[]): Board => {
  let now = board;
  for (const change of changes) {
    const next = applyChanges(now, [change]);
    if (next.tag === "err") throw new Error(JSON.stringify([change, next.error]));
    const read = readBoard(next.value);
    if (read.tag === "err") throw new Error(JSON.stringify([change, read.error]));
    now = read.value;
  }
  return now;
};
const same = (a: Board, b: Board): boolean => diffBoards(a, b).length === 0;

/** This function gives the changes of one random edit of a person. */
function edit(board: Board, rng: ReturnType<typeof random>, n: number): readonly BoardChange[] {
  const shape: BoardShape | undefined = board.shapes.length === 0 ? undefined : rng.pick(board.shapes);
  if (shape === undefined || rng.int(0, 6) === 0) {
    return [{ op: "add", shape: { id: `new-${n}`, layer: "front", kind: "note", rect: { x: n, y: n, w: 40, h: 40 }, color: "blue", text: "" }, index: rng.int(0, board.shapes.length) }];
  }
  switch (rng.int(0, 5)) {
    case 0:
      return removalOf(board, shape.id);
    case 1:
      return orderChanges(board, shape.id, rng.pick(["front", "forward", "backward", "back"] as const));
    case 2:
      return layerChanges(board, rng.pick(board.layers).id, rng.pick([1, -1] as const));
    case 3:
      return textChanges(board, shape, rng.pick(["", "Words", "Two\nlines"]));
    case 4:
      return colorChanges(shape, rng.pick(["green", "pink"] as const));
    default:
      return shape.kind === "arrow" ? [] : [{ op: "update", shape: movedShape(shape, rng.int(1, 50), rng.int(1, 50)) }];
  }
}

describe("the undo and redo of the board component", () => {
  it("goes back to the start and forward to the end for each random series of edits, and each single change gives a valid board", () => {
    for (let seed = 0; seed < 60; seed += 1) {
      const rng = random(seed);
      const history = boardHistory();
      const boards = [START];
      for (let n = 0; n < 12; n += 1) {
        const before = boards.at(-1)!;
        const changes = edit(before, rng, n);
        if (changes.length === 0) continue;
        const after = step(before, changes);
        history.record(before, after, changes);
        boards.push(after);
      }
      let now = boards.at(-1)!;
      for (const board of boards.slice(0, -1).toReversed()) {
        now = step(now, history.undo(now) ?? []);
        expect([seed, same(now, board)]).toEqual([seed, true]);
      }
      expect(history.counts().undo).toBe(0);
      for (const board of boards.slice(1)) {
        now = step(now, history.redo(now) ?? []);
        expect([seed, same(now, board)]).toEqual([seed, true]);
      }
      expect(history.counts().redo).toBe(0);
    }
  });

  it("brings a shape back before the arrows that end at it", () => {
    const after = step(START, removalOf(START, "b"));
    const back = inverseChanges(START, after);
    expect(back.map((c) => (c.op === "add" ? c.shape.id : c.op))).toEqual(["b", "ab", "bt"]);
    expect(same(step(after, back), START)).toBe(true);
  });

  it("keeps the work of an other person: an undo touches only its own shapes, and a newer value of a shape drops the step", () => {
    const move = (board: Board, id: string): readonly BoardChange[] => [{ op: "update", shape: movedShape(board.shapes.find((s) => s.id === id)!, 10, 0) }];
    const history = boardHistory();
    const mine = step(START, move(START, "a"));
    history.record(START, mine, move(START, "a"));
    const both = step(mine, move(mine, "b"));
    const undone = step(both, history.undo(both)!);
    expect(same(undone, step(START, move(START, "b")))).toBe(true);
    // Now the other person moves the same shape.
    const redone = step(undone, history.redo(undone)!);
    const other = step(redone, move(redone, "a"));
    expect(history.undo(other)).toBeUndefined();
    expect(history.counts()).toEqual({ undo: 0, redo: 0 });
  });

  it("does not apply a step to a locked layer, forgets the redo after a new step, and keeps a limited count of steps", () => {
    const history = boardHistory();
    const changes = [{ op: "update", shape: movedShape(START.shapes[1]!, 10, 0) }] as const;
    const after = step(START, changes);
    history.record(START, after, changes);
    expect(history.undo({ ...after, layers: after.layers.map((l) => ({ ...l, locked: true })) })).toBeUndefined();
    history.record(START, after, changes);
    history.undo(after);
    expect(history.counts()).toEqual({ undo: 0, redo: 1 });
    for (let i = 0; i < HISTORY_MAX + 5; i += 1) history.record(START, after, changes);
    expect(history.counts()).toEqual({ undo: HISTORY_MAX, redo: 0 });
    expect(boardHistory().undo(START)).toBeUndefined();
  });
});
