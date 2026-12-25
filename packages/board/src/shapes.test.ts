import { random } from "@mark1russell7/rigor-generators";
import { describe, expect, it } from "vitest";
import { sceneOf } from "./catalog-geometry.ts";
import { BOX_OUTLINES, emptyBoard, type ArrowEnd, type ArrowShape, type Board, type BoardShape, type BoxOutline } from "./document.ts";
import {
  arrowLine, borderPoint, boundsOf, centerOf, endShape, layerSets, outlineOf, roundCoordinate, shapeRect, solidRect, TEXT_METRIC, textRect, visibleShapes,
  type Point, type Rect, type TextMetric,
} from "./shapes.ts";

const RECT: Rect = { x: 100, y: 50, w: 80, h: 40 };
const box = (id: string, rect: Rect, outline: BoxOutline = "rect", layer = "main"): BoardShape => ({ id, layer, kind: "box", rect, outline });
const arrow = (id: string, from: ArrowEnd, to: ArrowEnd, layer = "main"): ArrowShape => ({ id, layer, kind: "arrow", from, to, head: "arrow" });
const boardOf = (...shapes: BoardShape[]): Board => ({
  ...emptyBoard("Plan"),
  layers: [{ id: "main", name: "Main" }, { id: "gone", name: "Gone", hidden: true }, { id: "fixed", name: "Fixed", locked: true }],
  shapes,
});
const text = (value: string): Extract<BoardShape, { kind: "text" }> => ({ id: "t", layer: "main", kind: "text", at: { x: 5, y: 6 }, size: "medium", text: value });

/** This function gives 1 for a point on the outline, less than 1 for a point in it, and more than 1 for a point out of it. */
function depth(rect: Rect, outline: BoxOutline, p: Point): number {
  const c = { x: rect.x + rect.w / 2, y: rect.y + rect.h / 2 };
  const u = Math.abs(p.x - c.x) / (rect.w / 2);
  const v = Math.abs(p.y - c.y) / (rect.h / 2);
  return outline === "ellipse" ? Math.sqrt(u * u + v * v) : outline === "diamond" ? u + v : Math.max(u, v);
}

describe("the rectangle of a text", () => {
  it("follows the longest line and the count of the lines", () => {
    expect(textRect(text("abcd\nab"))).toEqual({ x: 5, y: 6, w: 4 * 16 * 0.6, h: 2 * 16 * 1.25 });
  });

  it("follows the metric of the renderer, and gives an empty text the smallest width", () => {
    const metric: TextMetric = { font: { small: 14, medium: 18, large: 26, title: 40 }, lineHeight: 1.3, charWidth: 0.6, minWidth: 1 };
    expect(textRect(text("abcd"), metric)).toEqual({ x: 5, y: 6, w: 4 * 18 * 0.6, h: 18 * 1.3 });
    expect(textRect(text(""), metric)).toMatchObject({ w: 18, h: 18 * 1.3 });
    expect(solidRect(text(""))).toMatchObject({ w: 16 * TEXT_METRIC.minWidth });
  });
});

describe("borderPoint", () => {
  it("gives the end of each axis for each outline", () => {
    for (const outline of BOX_OUTLINES) {
      expect(borderPoint(RECT, outline, { x: 900, y: 70 }), outline).toEqual({ x: 180, y: 70 });
      expect(borderPoint(RECT, outline, { x: 140, y: -900 }), outline).toEqual({ x: 140, y: 50 });
      expect(borderPoint(RECT, outline, centerOf(RECT)), outline).toEqual({ x: 140, y: 70 });
    }
  });

  it("gives a point on the outline, on the side of the target, for each seed", () => {
    for (let seed = 0; seed < 300; seed += 1) {
      const { next: r } = random(seed);
      const rect = { x: r() * 200 - 100, y: r() * 200 - 100, w: 4 + r() * 300, h: 4 + r() * 300 };
      const toward = { x: r() * 2000 - 1000, y: r() * 2000 - 1000 };
      const c = centerOf(rect);
      for (const outline of BOX_OUTLINES) {
        const p = borderPoint(rect, outline, toward);
        expect(depth(rect, outline, p), `${outline} of seed ${seed}`).toBeCloseTo(1, 9);
        const cross = (p.x - c.x) * (toward.y - c.y) - (p.y - c.y) * (toward.x - c.x);
        expect(Math.abs(cross), `${outline} of seed ${seed}`).toBeLessThan(1e-6);
        expect((p.x - c.x) * (toward.x - c.x) + (p.y - c.y) * (toward.y - c.y)).toBeGreaterThan(0);
      }
    }
  });
});

describe("the line of an arrow", () => {
  const a = box("a", { x: 0, y: 0, w: 100, h: 50 }, "ellipse");
  const b = box("b", { x: 300, y: 200, w: 100, h: 50 }, "diamond");

  it("stops at the outline of each shape, and at a free point", () => {
    const board = boardOf(a, b);
    const line = arrowLine(board, arrow("x", { shape: "a" }, { shape: "b" }))!;
    expect(depth({ x: 0, y: 0, w: 100, h: 50 }, "ellipse", line.from)).toBeCloseTo(1, 9);
    expect(depth({ x: 300, y: 200, w: 100, h: 50 }, "diamond", line.to)).toBeCloseTo(1, 9);
    expect(arrowLine(board, arrow("x", { shape: "a" }, { at: { x: 500, y: 25 } }))).toEqual({ from: { x: 100, y: 25 }, to: { x: 500, y: 25 } });
  });

  it("gives null for a shape that is not on the board, and for an arrow as an end", () => {
    const x = arrow("x", { shape: "a" }, { shape: "gone" });
    const board = boardOf(a, x);
    expect(arrowLine(board, x)).toBeNull();
    expect(shapeRect(board, x)).toBeNull();
    expect(arrowLine(board, arrow("y", { shape: "a" }, { shape: "x" }))).toBeNull();
    expect(endShape(board, { shape: "a" })).toBe(a);
    expect(endShape(board, { shape: "gone" })).toBeUndefined();
    expect(endShape(board, { at: { x: 0, y: 0 } })).toBeUndefined();
  });

  it("is the route of the board component, so an arrow head touches an ellipse and a diamond", () => {
    const x = arrow("x", { shape: "a" }, { shape: "b" });
    const board = boardOf(a, b, x);
    const route = sceneOf(board).routes.get("x")!;
    const line = arrowLine(board, x)!;
    for (const end of ["from", "to"] as const) {
      expect(route[end].x).toBeCloseTo(line[end].x, 9);
      expect(route[end].y).toBeCloseTo(line[end].y, 9);
    }
  });
});

describe("the shapes of a board", () => {
  const board = boardOf(
    box("a", { x: 0, y: 0, w: 100, h: 50 }),
    box("h", { x: 9000, y: 0, w: 10, h: 10 }, "rect", "gone"),
    box("f", { x: -40, y: 80, w: 10, h: 10 }, "rounded", "fixed"),
    arrow("free", { at: { x: 0, y: 0 } }, { at: { x: 60, y: 300 } }),
  );

  it("gives the hidden and the locked layers, and leaves out the shapes of a hidden layer", () => {
    expect(layerSets(board)).toEqual({ hidden: new Set(["gone"]), locked: new Set(["fixed"]) });
    expect(visibleShapes(board).map((s) => s.id)).toEqual(["a", "f", "free"]);
  });

  it("gives the rectangle around the visible shapes and the arrows", () => {
    expect(boundsOf(board)).toEqual({ x: -40, y: 0, w: 140, h: 300 });
    expect(boundsOf(boardOf())).toBeNull();
    expect(boundsOf(boardOf(arrow("x", { shape: "a" }, { shape: "b" })))).toBeNull();
    expect(boundsOf(boardOf(text("ab")), { ...TEXT_METRIC, charWidth: 1 })).toMatchObject({ w: 32 });
  });

  it("gives the rectangle of an arrow with positive sides in each direction", () => {
    expect(shapeRect(board, arrow("x", { at: { x: 60, y: 300 } }, { at: { x: 0, y: 10 } }))).toEqual({ x: 0, y: 10, w: 60, h: 290 });
  });

  it("gives an outline to a box only, and two digits to a coordinate", () => {
    expect(outlineOf(box("d", RECT, "diamond"))).toBe("diamond");
    expect(outlineOf(text("a"))).toBe("rect");
    expect(roundCoordinate(1.23456)).toBe(1.23);
  });
});
