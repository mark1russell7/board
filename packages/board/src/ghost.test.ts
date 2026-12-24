import { random } from "@mark1russell7/rigor-generators";
import type { Rect } from "@mark1russell7/layout-contract";
import { describe, expect, it } from "vitest";
import { textBox } from "./catalog-geometry.ts";
import {
  applyChanges, BOARD_LIMITS, emptyBoard, GHOST_LIMITS, GHOST_SIDES, ghostAdd, ghostRect, readBoard,
  type Board, type BoardShape, type GhostSide,
} from "./index.ts";

const RECT: Rect = { x: 0, y: 0, w: 100, h: 50 };
const IDS = { box: "new", arrow: "link", layer: "main" };
const box = (id: string, rect: Rect, layer = "main"): BoardShape => ({ id, layer, kind: "box", rect, outline: "rounded", text: id });
const boardOf = (...shapes: BoardShape[]): Board => ({ ...emptyBoard("Plan"), layers: [{ id: "main", name: "Main" }, { id: "gone", name: "Gone", hidden: true }], shapes });
/** This function is the overlap rule of the test, written without the geometry package. */
const covers = (a: Rect, b: Rect): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const okValue = <T>(r: { tag: string; value?: T; error?: unknown }): T => {
  if (r.tag !== "ok") throw new Error(`expected ok, got ${JSON.stringify(r.error)}`);
  return r.value as T;
};

describe("ghostRect", () => {
  it("gives the size of the box, on its axis, one gap past each side", () => {
    const board = boardOf(box("a", RECT));
    const at = (side: GhostSide) => ghostRect(board, RECT, side, new Set(["a"]));
    expect(at("up")).toEqual({ x: 0, y: -(50 + GHOST_LIMITS.gap), w: 100, h: 50 });
    expect(at("right")).toEqual({ x: 100 + GHOST_LIMITS.gap, y: 0, w: 100, h: 50 });
    expect(at("down")).toEqual({ x: 0, y: 50 + GHOST_LIMITS.gap, w: 100, h: 50 });
    expect(at("left")).toEqual({ x: -(100 + GHOST_LIMITS.gap), y: 0, w: 100, h: 50 });
  });

  it("moves on past a box, a note, a text and an image", () => {
    const first = { x: 164, y: 0, w: 100, h: 50 };
    const blockers: BoardShape[] = [
      box("b", first),
      { id: "n", layer: "main", kind: "note", rect: first, color: "pink", text: "" },
      { id: "t", layer: "main", kind: "text", at: { x: 170, y: 10 }, size: "medium", text: "Words" },
      { id: "i", layer: "main", kind: "image", rect: first, file: { $file: "0".repeat(64), type: "image/png", name: "a.png" } } as unknown as BoardShape,
    ];
    for (const blocker of blockers) expect(ghostRect(boardOf(box("a", RECT), blocker), RECT, "right"), blocker.kind).toEqual({ x: 328, y: 0, w: 100, h: 50 });
  });

  it("does not move for a shape that only touches the place, for a hidden layer, for an arrow or for a skipped shape", () => {
    const first = { x: 164, y: 0, w: 100, h: 50 };
    const free = (...shapes: BoardShape[]) => ghostRect(boardOf(box("a", RECT), ...shapes), RECT, "right", new Set(["skipped"]));
    expect(free(box("b", { x: 264, y: 0, w: 100, h: 50 }))).toEqual(first);
    expect(free(box("b", first, "gone"))).toEqual(first);
    expect(free({ id: "x", layer: "main", kind: "arrow", from: { at: { x: 0, y: 25 } }, to: { at: { x: 900, y: 25 } }, head: "arrow" })).toEqual(first);
    expect(free(box("skipped", first))).toEqual(first);
  });

  it("gives the last place that it tries, and null when that place is blocked too", () => {
    const step = RECT.w + GHOST_LIMITS.gap;
    const wall = (places: number) => boardOf(box("wall", { x: step, y: 0, w: step * places - GHOST_LIMITS.gap, h: 50 }));
    expect(ghostRect(wall(GHOST_LIMITS.tries - 1), RECT, "right")).toEqual({ ...RECT, x: step * GHOST_LIMITS.tries });
    expect(ghostRect(wall(GHOST_LIMITS.tries), RECT, "right")).toBeNull();
  });

  it("gives null for a place past the range of a coordinate", () => {
    const edge = { ...RECT, x: BOARD_LIMITS.coordinate - 10 };
    expect(ghostRect(boardOf(), edge, "right")).toBeNull();
    expect(ghostRect(boardOf(), edge, "left")).not.toBeNull();
  });

  it("covers no shape of the picture, on 400 seeded boards and each side", () => {
    let moved = 0;
    for (let seed = 0; seed < 400; seed += 1) {
      const rng = random(seed);
      const shapes = Array.from({ length: rng.int(1, 40) }, (_, n): BoardShape => {
        const at = { x: rng.int(-900, 900), y: rng.int(-900, 900) };
        if (n > 0 && rng.int(1, 5) === 1) return { id: `s${n}`, layer: "main", kind: "text", at, size: "large", text: "Some words\nof a text" };
        return box(`s${n}`, { ...at, w: rng.int(20, 260), h: rng.int(20, 260) }, n > 0 && rng.int(1, 10) === 1 ? "gone" : "main");
      });
      const board = boardOf(...shapes);
      const from = (shapes[0] as Extract<BoardShape, { kind: "box" }>).rect;
      for (const side of GHOST_SIDES) {
        const rect = ghostRect(board, from, side, new Set(["s0"]));
        if (rect === null) continue;
        expect({ w: rect.w, h: rect.h }).toEqual({ w: from.w, h: from.h });
        expect(side === "up" || side === "down" ? rect.x : rect.y).toBe(side === "up" || side === "down" ? from.x : from.y);
        for (const s of shapes) {
          if (s.id === "s0" || s.layer === "gone" || s.kind === "arrow") continue;
          expect(covers(s.kind === "text" ? textBox(s) : s.rect, rect), `seed ${seed}, side ${side}, shape ${s.id}`).toBe(false);
        }
        const steps = Math.max(Math.abs(rect.x - from.x) / (from.w + GHOST_LIMITS.gap), Math.abs(rect.y - from.y) / (from.h + GHOST_LIMITS.gap));
        if (steps > 1) moved += 1;
      }
    }
    // The boards are crowded, so the rule had to look past the first place many times.
    expect(moved).toBeGreaterThan(100);
  });
});

describe("ghostAdd", () => {
  it("adds a box of the same outline with no text, and an arrow to it, as changes that a clean board takes", () => {
    const board = boardOf({ ...box("a", RECT), block: "systems/agent" } as BoardShape);
    const next = okValue(applyChanges(board, ghostAdd(board, "a", "down", IDS)));
    expect(next.shapes.slice(1)).toEqual([
      { id: "new", layer: "main", kind: "box", rect: { x: 0, y: 114, w: 100, h: 50 }, outline: "rounded" },
      { id: "link", layer: "main", kind: "arrow", from: { shape: "a" }, to: { shape: "new" }, head: "arrow" },
    ]);
    expect(okValue(readBoard(next))).toEqual(next);
  });

  it("adds a note of the same color for a note", () => {
    const board = boardOf({ id: "n", layer: "main", kind: "note", rect: RECT, color: "green", text: "Milk" });
    expect(ghostAdd(board, "n", "left", IDS)[0]).toEqual({ op: "add", index: 1, shape: { id: "new", layer: "main", kind: "note", rect: { x: -164, y: 0, w: 100, h: 50 }, color: "green", text: "" } });
  });

  it("gives no change for a text, an unknown id and a side with no clear place", () => {
    const text: BoardShape = { id: "t", layer: "main", kind: "text", at: { x: 0, y: 0 }, size: "small", text: "T" };
    const board = boardOf(box("a", RECT), text, box("wall", { x: 164, y: 0, w: BOARD_LIMITS.sizeMax, h: 50 }));
    expect(ghostAdd(board, "t", "up", IDS)).toEqual([]);
    expect(ghostAdd(board, "none", "up", IDS)).toEqual([]);
    expect(ghostAdd(board, "a", "right", IDS)).toEqual([]);
    expect(ghostAdd(board, "a", "left", IDS)).toHaveLength(2);
  });
});
