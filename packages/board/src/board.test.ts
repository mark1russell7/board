import { describe, expect, it } from "vitest";
import {
  BOARD_CHANGE_OPS, BOARD_LIMITS, CHANGES_MAX, EMPTY_BOARD_TITLE, applyChanges, arrowsOf, boardChanges, changeText, diffBoards, emptyBoard, isBoardChange, linkProblems,
  problemText, readBoard, readChanges, removeShapes,
  type Board, type BoardShape,
} from "./index.ts";

const box = (id: string, x = 0, y = 0): BoardShape => ({ id, layer: "main", kind: "box", rect: { x, y, w: 100, h: 60 }, outline: "rect", text: id });
const note = (id: string): BoardShape => ({ id, layer: "main", kind: "note", rect: { x: 300, y: 0, w: 120, h: 120 }, color: "yellow", text: "Buy milk\n  then eggs" });
const arrow = (id: string, from: string, to: string): BoardShape => ({ id, layer: "main", kind: "arrow", from: { shape: from }, to: { shape: to }, head: "arrow" });
const boardOf = (...shapes: BoardShape[]): Board => ({ ...emptyBoard("Plan"), shapes });

const okValue = <T>(r: { tag: string; value?: T; error?: unknown }): T => {
  if (r.tag !== "ok") throw new Error(`expected ok, got ${JSON.stringify(r.error)}`);
  return r.value as T;
};
const problemsOf = (value: unknown): string[] => {
  const r = readBoard(value);
  return r.tag === "err" ? r.error.map(problemText) : [];
};

describe("readBoard", () => {
  it("gives the same board for a clean board", () => {
    const board = boardOf(box("a"), note("n"), arrow("x", "a", "n"), { id: "t", layer: "main", kind: "text", at: { x: 5, y: 5 }, size: "title", text: "Week 1" });
    expect(okValue(readBoard(JSON.parse(JSON.stringify(board))))).toEqual(board);
  });

  it("drops unknown fields and fills the defaults", () => {
    const read = okValue(readBoard({ format: "board/1", title: "  Plan  ", extra: 1, layers: [{ id: "main", name: "Main", color: "red" }], shapes: [{ id: "a", layer: "main", kind: "box", rect: { x: 0, y: 0, w: 10, h: 10 }, junk: true }, { id: "n", layer: "main", kind: "note", rect: { x: 0, y: 0, w: 10, h: 10 } }] }));
    expect(read).toEqual({ format: "board/1", title: "Plan", layers: [{ id: "main", name: "Main" }], shapes: [{ id: "a", layer: "main", kind: "box", rect: { x: 0, y: 0, w: 10, h: 10 }, outline: "rect" }, { id: "n", layer: "main", kind: "note", rect: { x: 0, y: 0, w: 10, h: 10 }, color: "yellow", text: "" }] });
  });

  it("keeps the spaces and line breaks of a note", () => {
    expect(okValue(readBoard(boardOf(note("n")))).shapes[0]).toMatchObject({ text: "Buy milk\n  then eggs" });
  });

  it("gives the path of each bad field", () => {
    expect(problemsOf(null)).toEqual(["The board is not a record"]);
    expect(problemsOf({ ...boardOf(), format: "board/2" })).toEqual(["format is not board/1"]);
    expect(problemsOf({ ...boardOf(), title: " " })).toEqual(["title is empty"]);
    expect(problemsOf(boardOf({ ...box("a"), rect: { x: 0, y: Number.NaN, w: 2, h: 10 } } as BoardShape))).toEqual(["shapes[0].rect.y is not a finite number", "shapes[0].rect.w is not from 4 to 100000"]);
    expect(problemsOf(boardOf({ ...box("a"), id: "a b" } as BoardShape))).toEqual(["shapes[0].id is not an id: 1 to 40 letters, digits, - or _"]);
    expect(problemsOf(boardOf({ ...box("a"), kind: "circle" } as unknown as BoardShape))).toEqual(["shapes[0].kind is not one of box, note, text, arrow, image"]);
    expect(problemsOf(boardOf({ ...arrow("x", "a", "b"), from: { shape: "a", at: { x: 0, y: 0 } } } as BoardShape))).toEqual(["shapes[0].from has a shape and a point: give one of them"]);
  });

  it("refuses a coordinate past the limit and a text over the limit", () => {
    expect(problemsOf(boardOf(box("a", BOARD_LIMITS.coordinate + 1)))).toEqual(["shapes[0].rect.x is past 1000000"]);
    expect(problemsOf(boardOf({ ...note("n"), text: "x".repeat(BOARD_LIMITS.text + 1) } as BoardShape))).toEqual(["shapes[0].text has more than 2000 characters"]);
  });

  it("gives at most 20 problems", () => {
    const shapes = Array.from({ length: 30 }, (_, i) => ({ id: `s${i}`, layer: "main", kind: "box" }));
    expect(problemsOf({ ...boardOf(), shapes })).toHaveLength(20);
  });
});

describe("linkProblems", () => {
  it("finds repeated ids, unknown layers and bad arrow ends", () => {
    const board = boardOf(box("a"), box("a"), { ...box("b"), layer: "gone" } as BoardShape, arrow("x", "a", "zz"), arrow("y", "a", "x"), arrow("z", "b", "b"));
    expect(linkProblems(board).map(problemText)).toEqual([
      "shapes[1].id repeats the shape id a",
      "shapes[2].layer names the unknown layer gone",
      "shapes[3].to.shape names the unknown shape zz",
      "shapes[4].to.shape names an arrow: an arrow joins shapes that are not arrows",
      "shapes[5] joins a shape to itself",
    ]);
  });

  it("accepts an arrow with free ends", () => {
    expect(linkProblems(boardOf({ id: "x", layer: "main", kind: "arrow", from: { at: { x: 0, y: 0 } }, to: { at: { x: 9, y: 9 } }, head: "none" }))).toEqual([]);
  });

  it("refuses a board with no layer", () => {
    expect(linkProblems({ ...boardOf(), layers: [] }).map(problemText)).toEqual(["layers is empty: a board has one layer at least"]);
  });
});

describe("removeShapes", () => {
  it("removes the arrows of a removed shape", () => {
    const board = boardOf(box("a"), box("b"), box("c"), arrow("x", "a", "b"), arrow("y", "b", "c"));
    expect(arrowsOf(board, "b").map((s) => s.id)).toEqual(["x", "y"]);
    expect(removeShapes(board, ["a"]).shapes.map((s) => s.id)).toEqual(["b", "c", "y"]);
    expect(linkProblems(removeShapes(board, ["b"]))).toEqual([]);
  });
});

describe("diffBoards and applyChanges", () => {
  const a = boardOf(box("a"), box("b"), note("n"), arrow("x", "a", "b"));

  it("gives no change for an equal board", () => {
    expect(diffBoards(a, JSON.parse(JSON.stringify(a)))).toEqual([]);
  });

  it("finds each kind of change, and the changes rebuild the second board", () => {
    const b: Board = { ...a, title: "Plan 2", layers: [...a.layers, { id: "claude", name: "Claude", hidden: true }], shapes: [note("n"), box("b", 50, 50), box("c"), box("a")] };
    const changes = diffBoards(a, b);
    expect(changes.map((c) => c.op)).toEqual(["title", "layers", "remove", "update", "add", "order"]);
    expect(okValue(applyChanges(a, changes))).toEqual(b);
    expect(changes.map((c) => changeText(c, a))).toEqual(["renamed the board to Plan 2", "changed the layers", "removed an arrow", "moved a box", "added a box", "changed the order of the shapes"]);
  });

  it("applies old changes to a newer version when they fit", () => {
    const mine = boardOf(...a.shapes, box("m", 400, 400));
    const theirs = boardOf(...a.shapes.map((s) => (s.id === "a" ? box("a", 10, 10) : s)));
    expect(okValue(applyChanges(theirs, diffBoards(a, mine))).shapes.map((s) => s.id)).toEqual(["a", "b", "n", "x", "m"]);
  });

  it("gives a problem for a change that does not fit", () => {
    const r = applyChanges(boardOf(), [{ op: "remove", id: "a" }]);
    expect(r.tag === "err" && r.error.map(problemText)).toEqual(["changes[0] removes the unknown shape a"]);
    const dup = applyChanges(a, [{ op: "add", shape: box("a"), index: 0 }]);
    expect(dup.tag === "err" && dup.error.map(problemText)).toEqual(["changes[0] adds the shape a, which exists"]);
  });

  it("checks the links after the changes", () => {
    const r = applyChanges(a, [{ op: "remove", id: "b" }]);
    expect(r.tag === "err" && r.error.map(problemText)).toEqual(["shapes[2].to.shape names the unknown shape b"]);
  });

  it("puts the shapes that an order does not name after the named shapes", () => {
    const r = applyChanges(boardOf(box("a"), box("b"), box("c")), [{ op: "order", ids: ["c", "a"] }]);
    expect(okValue(r).shapes.map((s) => s.id)).toEqual(["c", "a", "b"]);
  });
});

describe("readChanges", () => {
  const a = boardOf(box("a"), box("b"), note("n"), arrow("x", "a", "b"));
  const words = (value: unknown, max?: number): string[] => {
    const r = readChanges(value, { max });
    return r.tag === "err" ? r.error.map(problemText) : [];
  };

  it("gives the same changes for each op of a change", () => {
    const b: Board = { ...a, title: "Plan 2", layers: [...a.layers, { id: "claude", name: "Claude", hidden: true }], shapes: [note("n"), box("b", 50, 50), box("c"), box("a")] };
    const changes = diffBoards(a, b);
    expect(new Set(changes.map((c) => c.op))).toEqual(new Set(BOARD_CHANGE_OPS));
    const read = okValue(readChanges(JSON.parse(JSON.stringify(changes))));
    expect(read).toEqual(changes);
    expect(okValue(applyChanges(a, read))).toEqual(b);
    expect(okValue(readChanges([]))).toEqual([]);
  });

  it("drops unknown fields, fills the defaults and trims a title", () => {
    const shape = { id: "n", layer: "main", kind: "note", rect: { x: 0, y: 0, w: 50, h: 50 }, extra: 1 };
    expect(okValue(readChanges([{ op: "add", shape, index: 0, extra: 1 }, { op: "title", title: " Plan " }]))).toEqual([
      { op: "add", shape: { id: "n", layer: "main", kind: "note", rect: { x: 0, y: 0, w: 50, h: 50 }, color: "yellow", text: "" }, index: 0 },
      { op: "title", title: "Plan" },
    ]);
  });

  it("gives the path and the problem of each bad change, and not only of the first one", () => {
    expect(words([
      { op: "remove", id: "a" },
      null,
      { op: "move", id: "a" },
      { op: "add", shape: { ...box("c"), rect: { x: 0, y: 0, w: 1, h: 9 } }, index: -1 },
      { op: "update" },
      { op: "remove", id: "a b" },
      { op: "order", ids: ["a", 1] },
      { op: "order" },
      { op: "title", title: " " },
      { op: "layers", layers: [{ id: "main" }] },
    ])).toEqual([
      "changes[1] is not a record",
      "changes[2].op is not one of add, remove, update, order, title, layers",
      "changes[3].shape.rect.w is not from 4 to 100000",
      "changes[3].index is not a whole number from 0",
      "changes[4].shape is not a record",
      "changes[5].id is not an id: 1 to 40 letters, digits, - or _",
      "changes[6].ids[1] is not an id: 1 to 40 letters, digits, - or _",
      "changes[7].ids is not a list",
      "changes[8].title is empty",
      "changes[9].layers[0].name is missing",
    ]);
  });

  it("refuses a value that is not a list, and a list over the limit", () => {
    expect(words({ op: "remove", id: "a" })).toEqual(["changes is not a list"]);
    const two = [{ op: "remove", id: "a" }, { op: "remove", id: "b" }];
    expect(words(two, 1)).toEqual(["changes has more than 1 items"]);
    expect(words(two, 2)).toEqual([]);
    expect(CHANGES_MAX).toBeGreaterThan(2 * BOARD_LIMITS.shapes);
  });

  it("reads each change that isBoardChange refuses as a problem", () => {
    const bad: unknown[] = [null, "add", [], {}, { op: "add", shape: box("a") }, { op: "add", shape: box("a"), index: 1.5 }, { op: "remove", id: 3 }, { op: "title" }, { op: "layers", layers: {} }];
    for (const value of bad) expect(words([value]).length, JSON.stringify(value)).toBeGreaterThan(0);
  });
});

describe("boardChanges", () => {
  const a = boardOf(box("a"), box("b"), note("n"), arrow("x", "a", "b"));

  it("has an empty board that the reader accepts", () => {
    const empty = boardChanges.empty();
    expect(empty).toEqual(emptyBoard(EMPTY_BOARD_TITLE));
    expect(okValue(boardChanges.read(empty))).toEqual(empty);
  });

  it("rebuilds a board from the empty board with the changes of its first version", () => {
    const first = boardChanges.diff(boardChanges.empty(), a);
    expect(first.map((c) => c.op)).toEqual(["title", "add", "add", "add", "add"]);
    expect(okValue(boardChanges.apply(boardChanges.empty(), first))).toEqual(a);
  });

  it("gives the functions of the package", () => {
    expect(boardChanges.diff).toBe(diffBoards);
    expect(boardChanges.apply).toBe(applyChanges);
    expect(boardChanges.read).toBe(readBoard);
    expect(boardChanges.changeText).toBe(changeText);
    expect(boardChanges.problemText).toBe(problemText);
    expect(boardChanges.isChange).toBe(isBoardChange);
    expect(Object.isFrozen(boardChanges)).toBe(true);
  });

  it("knows the form of each op of a change", () => {
    const b: Board = { ...a, title: "Plan 2", layers: [...a.layers, { id: "claude", name: "Claude", hidden: true }], shapes: [note("n"), box("b", 50, 50), box("c"), box("a")] };
    const changes = diffBoards(a, b);
    expect(new Set(changes.map((c) => c.op))).toEqual(new Set(BOARD_CHANGE_OPS));
    expect(changes.every(isBoardChange)).toBe(true);
  });

  it("refuses a value that is not a change", () => {
    const bad: unknown[] = [
      null, "add", [], {}, { op: "move" }, { op: "add", shape: box("a") }, { op: "add", shape: box("a"), index: 1.5 }, { op: "update" },
      { op: "remove", id: 3 }, { op: "order", ids: ["a", 1] }, { op: "order" }, { op: "title" }, { op: "layers", layers: {} },
    ];
    expect(bad.filter((value) => isBoardChange(value))).toEqual([]);
  });
});
