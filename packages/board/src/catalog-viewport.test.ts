import { random } from "@mark1russell7/rigor-generators";
import { describe, expect, it } from "vitest";
import { panned, toBoard, toScreen, UNIT_LIMITS, unitOf, ZOOM_STEP, zoomed } from "./catalog-viewport.ts";

describe("the viewport of the board component", () => {
  it("keeps the point under the pointer at its place for each zoom, and gives the point of the board back", () => {
    for (let seed = 0; seed < 200; seed += 1) {
      const rng = random(seed);
      const frame = { x: rng.int(-900, 900), y: rng.int(-900, 900), w: rng.int(300, 2000), h: rng.int(300, 2000) };
      const size = { w: rng.int(200, 1500), h: rng.int(200, 900) };
      const at = { x: rng.int(0, size.w), y: rng.int(0, size.h) };
      const point = toBoard(at, frame, size);
      const again = toScreen(point, frame, size);
      expect(again.x).toBeCloseTo(at.x, 6);
      expect(again.y).toBeCloseTo(at.y, 6);
      const near = zoomed(frame, size, at, rng.pick([ZOOM_STEP, 1 / ZOOM_STEP, 3, 0.2]));
      const same = toBoard(at, near, size);
      expect(same.x).toBeCloseTo(point.x, 6);
      expect(same.y).toBeCloseTo(point.y, 6);
      expect(near.w / near.h).toBeCloseTo(frame.w / frame.h, 6);
    }
  });

  it("stops a zoom at its limits, and a zoom in from a frame past the limit still works", () => {
    const size = { w: 100, h: 100 };
    const at = { x: 50, y: 50 };
    const frame = { x: 0, y: 0, w: 100, h: 100 };
    expect(unitOf(zoomed(frame, size, at, 1e6), size)).toBeCloseTo(UNIT_LIMITS.min);
    expect(unitOf(zoomed(frame, size, at, 1e-6), size)).toBeCloseTo(UNIT_LIMITS.max);
    const large = { x: 0, y: 0, w: 100000, h: 100000 };
    expect(unitOf(zoomed(large, size, at, 0.5), size)).toBeCloseTo(1000);
    expect(unitOf(zoomed(large, size, at, 2), size)).toBeCloseTo(500);
  });

  it("moves the shapes with the pointer, and works for a picture with no size", () => {
    const frame = { x: 0, y: 0, w: 200, h: 100 };
    expect(panned(frame, { w: 100, h: 50 }, 10, -5)).toEqual({ x: -20, y: 10, w: 200, h: 100 });
    expect(toBoard({ x: 0, y: 0 }, frame, { w: 0, h: 0 })).toEqual({ x: 100, y: 50 });
  });
});
