import { describe, expect, it } from "vitest";
import { emptyBoard, type Board } from "./document.ts";
import { drawingLayer, freshId, FRAME_MIN, FRAME_PADDING, headPoints, leaveBox, lockedShapes, routeOf, sceneOf, visibleShapes } from "./catalog-geometry.ts";

const BOARD: Board = {
  ...emptyBoard("Plan"),
  layers: [{ id: "main", name: "Main" }, { id: "back", name: "Back", hidden: true }, { id: "lock", name: "Lock", locked: true }],
  shapes: [
    { id: "a", layer: "main", kind: "box", rect: { x: 0, y: 0, w: 100, h: 50 }, outline: "rect" },
    { id: "b", layer: "main", kind: "note", rect: { x: 300, y: 0, w: 100, h: 100 }, color: "pink", text: "Note" },
    { id: "h", layer: "back", kind: "box", rect: { x: 900, y: 900, w: 10, h: 10 }, outline: "rect" },
    { id: "l", layer: "lock", kind: "text", at: { x: 0, y: 200 }, size: "small", text: "Locked" },
    { id: "ab", layer: "main", kind: "arrow", from: { shape: "a" }, to: { shape: "b" }, head: "arrow" },
    { id: "ah", layer: "main", kind: "arrow", from: { shape: "a" }, to: { shape: "h" }, head: "arrow" },
  ],
};

describe("the geometry of the board component", () => {
  it("leaves out the shapes of a hidden layer, and the arrows that end at them", () => {
    const scene = sceneOf(BOARD);
    expect(visibleShapes(BOARD).map((s) => s.id)).toEqual(["a", "b", "l", "ab", "ah"]);
    expect([...scene.boxes.keys()]).toEqual(["a", "b", "l"]);
    expect([...scene.routes.keys()]).toEqual(["ab"]);
    // The hidden box at 900 does not widen the frame.
    expect(scene.frame.x + scene.frame.w).toBeLessThan(500);
  });

  it("starts an arrow at the border of its first box and ends it at the border of its second box", () => {
    const route = sceneOf(BOARD).routes.get("ab")!;
    // The centers are (50, 25) and (350, 50). The line leaves the first box at x = 100, and enters the second box at x = 300.
    expect(route.from.x).toBeCloseTo(100);
    expect(route.to.x).toBeCloseTo(300);
    expect(route.from.y).toBeGreaterThan(25);
  });

  it("gives an empty board the smallest frame, and a small board a frame that holds it with a space", () => {
    expect(sceneOf(emptyBoard("Empty")).frame).toEqual({ x: 0, y: 0, ...FRAME_MIN });
    const small = sceneOf({ ...emptyBoard("One"), shapes: [{ id: "a", layer: "main", kind: "box", rect: { x: 100, y: 100, w: 20, h: 20 }, outline: "rect" }] }).frame;
    expect(small.w).toBe(FRAME_MIN.w);
    expect(small.h).toBe(FRAME_MIN.h);
    expect(small.x).toBeLessThan(100 - FRAME_PADDING + 1);
    expect(small.x + small.w).toBeGreaterThan(120 + FRAME_PADDING - 1);
  });

  it("gives the route of an arrow with a free end, and none for an end with no box", () => {
    const boxes = new Map([["a", { x: 0, y: 0, w: 10, h: 10 }]]);
    expect(routeOf({ id: "x", layer: "main", kind: "arrow", from: { shape: "a" }, to: { at: { x: 50, y: 5 } }, head: "none" }, boxes)).toEqual({ from: { x: 10, y: 5 }, to: { x: 50, y: 5 } });
    expect(routeOf({ id: "x", layer: "main", kind: "arrow", from: { shape: "zz" }, to: { at: { x: 50, y: 5 } }, head: "none" }, boxes)).toBeUndefined();
  });

  it("leaves a box at its center for a point at its center, and makes a head that points at the end", () => {
    expect(leaveBox({ x: 0, y: 0, w: 10, h: 10 }, { x: 5, y: 5 })).toEqual({ x: 5, y: 5 });
    const [tip, left, right] = headPoints({ from: { x: 0, y: 0 }, to: { x: 100, y: 0 } }, 10);
    expect(tip).toEqual({ x: 100, y: 0 });
    expect(left.x).toBe(90);
    expect(right.x).toBe(90);
    expect(left.y).toBe(-right.y);
  });

  it("finds the locked shapes, the layer of a new shape and a new id", () => {
    expect([...lockedShapes(BOARD)]).toEqual(["l"]);
    expect(drawingLayer(BOARD)).toBe("main");
    expect(drawingLayer({ ...BOARD, layers: BOARD.layers.slice(1) })).toBeUndefined();
    expect(freshId(BOARD, "box")).toBe("box-1");
    expect(freshId({ ...BOARD, shapes: [{ ...BOARD.shapes[0]!, id: "box-1" }] }, "box")).toBe("box-2");
  });
});
