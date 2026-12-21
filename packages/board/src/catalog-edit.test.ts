import { random } from "@mark1russell7/rigor-generators";
import { describe, expect, it } from "vitest";
import { applyChanges, type BoardChange } from "./changes.ts";
import { colorChanges, CORNERS, joinsItself, layerChanges, movedShape, orderChanges, removalOf, resizedRect, RESIZE_MIN, resizedShape, shapeAt, textChanges } from "./catalog-edit.ts";
import { sceneOf } from "./catalog-geometry.ts";
import { BOARD_LIMITS, emptyBoard, type Board, type BoardShape } from "./document.ts";
import { readBoard } from "./read.ts";

const BOARD: Board = {
  ...emptyBoard("Plan"),
  layers: [{ id: "back", name: "Back" }, { id: "front", name: "Front" }, { id: "gone", name: "Gone", hidden: true }],
  shapes: [
    { id: "a", layer: "back", kind: "box", rect: { x: 0, y: 0, w: 100, h: 50 }, outline: "rect", text: "A" },
    { id: "h", layer: "gone", kind: "box", rect: { x: 0, y: 0, w: 100, h: 50 }, outline: "rect" },
    { id: "n", layer: "front", kind: "note", rect: { x: 50, y: 0, w: 100, h: 100 }, color: "pink", text: "N" },
    { id: "t", layer: "back", kind: "text", at: { x: 0, y: 200 }, size: "small", text: "T" },
    { id: "an", layer: "front", kind: "arrow", from: { shape: "a" }, to: { shape: "n" }, head: "arrow", text: "goes" },
  ],
};
const shape = (id: string): BoardShape => BOARD.shapes.find((s) => s.id === id)!;
/** This function applies the changes one by one, because a host gets each one as its own event. */
const applied = (changes: readonly BoardChange[], board: Board = BOARD): Board => {
  let now = board;
  for (const change of changes) {
    const next = applyChanges(now, [change]);
    if (next.tag === "err") throw new Error(JSON.stringify(next.error));
    now = next.value;
  }
  const read = readBoard(now);
  if (read.tag === "err") throw new Error(JSON.stringify(read.error));
  return now;
};
const idsOf = (board: Board): string[] => board.shapes.map((s) => s.id);

describe("the edits of the board component", () => {
  it("moves a box, a note and a text in whole units inside the limits, and an arrow follows its ends", () => {
    expect(movedShape(shape("a"), 10.4, -3.6)).toMatchObject({ rect: { x: 10, y: -4, w: 100, h: 50 } });
    expect(movedShape(shape("n"), 1, 1)).toMatchObject({ rect: { x: 51, y: 1 }, color: "pink" });
    expect(movedShape(shape("t"), 5, 5)).toMatchObject({ at: { x: 5, y: 205 } });
    expect(movedShape(shape("a"), 1e9, -1e9)).toMatchObject({ rect: { x: BOARD_LIMITS.coordinate, y: -BOARD_LIMITS.coordinate } });
    expect(movedShape(shape("an"), 5, 5)).toBe(shape("an"));
  });

  it("keeps the opposite corner at its place for each resize, and keeps the size in its limits", () => {
    for (let seed = 0; seed < 200; seed += 1) {
      const rng = random(seed);
      const rect = { x: rng.int(-500, 500), y: rng.int(-500, 500), w: rng.int(4, 400), h: rng.int(4, 400) };
      const corner = rng.pick(CORNERS);
      const next = resizedRect(rect, corner, rng.int(-900, 900), rng.int(-900, 900));
      const fixedX = (r: typeof rect): number => (corner.endsWith("w") ? r.x + r.w : r.x);
      const fixedY = (r: typeof rect): number => (corner.startsWith("n") ? r.y + r.h : r.y);
      expect([seed, fixedX(next), fixedY(next)]).toEqual([seed, fixedX(rect), fixedY(rect)]);
      expect(next.w).toBeGreaterThanOrEqual(Math.min(RESIZE_MIN, rect.w));
      expect(next.h).toBeGreaterThanOrEqual(Math.min(RESIZE_MIN, rect.h));
    }
    expect(resizedShape(shape("a"), "se", 20, 10)).toMatchObject({ rect: { x: 0, y: 0, w: 120, h: 60 } });
    expect(resizedShape(shape("t"), "se", 20, 10)).toBe(shape("t"));
  });

  it("changes the text, drops an empty text of a box, and removes a free text with no words", () => {
    expect(applied(textChanges(BOARD, shape("a"), "New\nline")).shapes[0]).toMatchObject({ text: "New\nline" });
    expect(applied(textChanges(BOARD, shape("a"), "")).shapes[0]).not.toHaveProperty("text");
    expect(applied(textChanges(BOARD, shape("n"), "")).shapes[2]).toMatchObject({ text: "" });
    expect(idsOf(applied(textChanges(BOARD, shape("t"), "  ")))).toEqual(["a", "h", "n", "an"]);
  });

  it("changes the color of a note only, and removes a shape with its arrows", () => {
    expect(applied(colorChanges(shape("n"), "blue")).shapes[2]).toMatchObject({ color: "blue" });
    expect(colorChanges(shape("n"), "pink")).toEqual([]);
    expect(colorChanges(shape("a"), "blue")).toEqual([]);
    expect(idsOf(applied(removalOf(BOARD, "a")))).toEqual(["h", "n", "t"]);
  });

  it("moves a shape in the paint order, and a step goes past the next shape that a person sees", () => {
    expect(idsOf(applied(orderChanges(BOARD, "a", "front")))).toEqual(["h", "n", "t", "an", "a"]);
    expect(idsOf(applied(orderChanges(BOARD, "a", "forward")))).toEqual(["h", "n", "a", "t", "an"]);
    expect(idsOf(applied(orderChanges(BOARD, "n", "backward")))).toEqual(["n", "a", "h", "t", "an"]);
    expect(idsOf(applied(orderChanges(BOARD, "t", "back")))).toEqual(["t", "a", "h", "n", "an"]);
    for (const [id, step] of [["a", "back"], ["a", "backward"], ["an", "front"], ["an", "forward"], ["zz", "front"]] as const) expect(orderChanges(BOARD, id, step)).toEqual([]);
  });

  it("moves a layer with its shapes, and the other shapes keep their places", () => {
    const next = applied(layerChanges(BOARD, "back", 1));
    expect(next.layers.map((l) => l.id)).toEqual(["front", "back", "gone"]);
    expect(idsOf(next)).toEqual(["n", "h", "an", "a", "t"]);
    expect(layerChanges(BOARD, "back", -1)).toEqual([]);
    expect(layerChanges(BOARD, "gone", 1)).toEqual([]);
    expect(layerChanges(BOARD, "zz", 1)).toEqual([]);
    const empty = { ...BOARD, shapes: [] };
    expect(layerChanges(empty, "back", 1).map((c) => c.op)).toEqual(["layers"]);
  });

  it("finds the top shape at a point, and never an arrow or a hidden shape", () => {
    const scene = sceneOf(BOARD);
    expect(shapeAt(scene, { x: 75, y: 25 })).toBe("n");
    expect(shapeAt(scene, { x: 10, y: 25 })).toBe("a");
    expect(shapeAt(scene, { x: 900, y: 25 })).toBeUndefined();
    expect(joinsItself({ shape: "a" }, { shape: "a" })).toBe(true);
    expect(joinsItself({ shape: "a" }, { at: { x: 0, y: 0 } })).toBe(false);
  });
});
