import { describe, expect, it } from "vitest";
import { fakeHost, listenerCount, type FakeElement, type FakeEvent } from "../test/fake-page.ts";
import { applyChanges, type BoardChange } from "./changes.ts";
import { emptyBoard, type Board, type BoardShape } from "./document.ts";
import { mountBoard, NUDGE, type BoardProps } from "./catalog-mount.ts";
import { DRAG_THRESHOLD } from "./catalog-pointer.ts";
import { BOARD_CSS } from "./catalog-view.ts";
import { BOARD_GESTURE_SPAN, BOARD_METRICS, BOARD_RENDER_SPAN, type BoardAttributes, type BoardTelemetry } from "./catalog-telemetry.ts";

const BOARD: Board = {
  ...emptyBoard("Plan"),
  layers: [{ id: "main", name: "Main" }, { id: "top", name: "Top" }, { id: "lock", name: "Lock", locked: true }],
  shapes: [
    { id: "a", layer: "main", kind: "box", rect: { x: 0, y: 0, w: 160, h: 80 }, outline: "rounded", text: "Plan" },
    { id: "b", layer: "main", kind: "note", rect: { x: 300, y: 0, w: 120, h: 120 }, color: "yellow", text: "Buy\nmilk" },
    { id: "ab", layer: "main", kind: "arrow", from: { shape: "a" }, to: { shape: "b" }, head: "arrow" },
    { id: "t", layer: "top", kind: "text", at: { x: 0, y: 200 }, size: "large", text: "Words" },
    { id: "k", layer: "lock", kind: "box", rect: { x: 300, y: 200, w: 80, h: 40 }, outline: "rect" },
  ],
};

/** The frame of `BOARD` is 640 wide and 400 high. The picture has half of its size on the screen, so one pixel is two units. */
const SCREEN = { left: 10, top: 20, width: 320, height: 200 };

/** This function mounts a board with a host that applies each change: at once, or later with `flush`. */
function live(options: { rows?: Board; props?: BoardProps; late?: boolean; telemetry?: BoardTelemetry } = {}) {
  const host = fakeHost();
  const events: BoardChange[] = [];
  let rows = options.rows ?? BOARD;
  const props = options.props ?? {};
  const mount = mountBoard(host as unknown as HTMLElement, {
    props,
    rows,
    telemetry: options.telemetry,
    emit: (_event, { change }) => {
      events.push(change);
      const next = applyChanges(rows, [change]);
      if (next.tag === "err") throw new Error(JSON.stringify(next.error));
      rows = next.value;
      if (options.late !== true) mount.update(rows, props);
    },
  });
  const stage = host.byClass("board-stage")[0]!;
  stage.box = SCREEN;
  const group = (id: string): FakeElement => stage.find((e) => e.getAttribute("data-shape") === id)[0]!;
  const run = (command: string): FakeElement => host.find((e) => e.getAttribute("data-run") === command)[0]!;
  let time = 0;
  /** This function sends one pointer event. The press goes to its target, and the captured events go to the picture. */
  const pointer = (type: string, x: number, y: number, init: Record<string, unknown> = {}, target: FakeElement = stage): FakeEvent =>
    target.dispatch(type, { pointerId: 1, pointerType: "mouse", button: 0, clientX: x, clientY: y, timeStamp: (time += 1000), ...init });
  const drag = (target: FakeElement, by: readonly [number, number], end: "pointerup" | "pointercancel" | "none" = "pointerup"): void => {
    pointer("pointerdown", 100, 100, {}, target);
    pointer("pointermove", 100 + by[0] / 2, 100 + by[1] / 2);
    pointer("pointermove", 100 + by[0], 100 + by[1]);
    if (end !== "none") pointer(end, 100 + by[0], 100 + by[1]);
  };
  const tap = (target: FakeElement, at: readonly [number, number] = [100, 100], when?: number): void => {
    const init = when === undefined ? {} : { timeStamp: when };
    pointer("pointerdown", at[0], at[1], init, target);
    pointer("pointerup", at[0], at[1], init);
    stage.dispatch("click", { clientX: at[0], clientY: at[1], detail: 1 });
  };
  const key = (name: string, init: Record<string, unknown> = {}, target?: FakeElement): FakeEvent => (target ?? host.page.activeElement ?? stage).dispatch("keydown", { key: name, ...init });
  const editor = (): FakeElement | undefined => host.byClass("board-editor")[0];
  /** This function gives the place on the screen of a point of the board. */
  const at = (x: number, y: number): readonly [number, number] => {
    const [left, top, w] = stage.getAttribute("viewBox")!.split(" ").map(Number) as [number, number, number];
    const unit = w / SCREEN.width;
    return [SCREEN.left + (x - left) / unit, SCREEN.top + (y - top) / unit];
  };
  return {
    host, events, mount, stage, group, run, pointer, drag, tap, key, editor, at,
    shape: (id: string): BoardShape | undefined => rows.shapes.find((s) => s.id === id),
    rows: () => rows,
    flush: () => mount.update(rows, props),
    set: (next: Board) => mount.update((rows = next), props),
    grip: (corner: string) => stage.find((e) => e.getAttribute("data-corner") === corner)[0],
    status: () => host.byClass("board-status")[0]!.textContent,
    body: (id: string) => group(id).byClass("board-body")[0]!,
    view: () => stage.getAttribute("viewBox")!.split(" ").map(Number) as [number, number, number, number],
    active: () => host.page.activeElement,
  };
}

describe("a drag of a shape", () => {
  it("moves the shape live with its arrow, and gives one change at the end", () => {
    const { drag, group, pointer, events, body, stage, active } = live();
    const line = (): string => group("ab").byClass("board-arrow-line")[0]!.getAttribute("x1")!;
    const before = line();
    drag(group("a"), [20, 40], "none");
    expect(events).toEqual([]);
    expect(stage.captured.has(1)).toBe(true);
    expect([body("a").getAttribute("x"), body("a").getAttribute("y")]).toEqual(["40", "80"]);
    expect(line()).not.toBe(before);
    pointer("pointerup", 120, 140);
    expect(events).toEqual([{ op: "update", shape: { ...BOARD.shapes[0], rect: { x: 40, y: 80, w: 160, h: 80 } } }]);
    expect(active()).toBe(group("a"));
    // The browser sends a click after the drag. It adds and chooses nothing.
    stage.dispatch("click", { clientX: 120, clientY: 140, detail: 1 });
    expect(group("a").getAttribute("aria-pressed")).toBe("true");
    expect(events).toHaveLength(1);
  });

  it("goes back with Escape and with a lost pointer, gives no change, and keeps the choice", () => {
    for (const stop of ["Escape", "pointercancel"]) {
      const { drag, group, key, pointer, events, body } = live();
      drag(group("a"), [20, 40], "none");
      if (stop === "Escape") expect(key("Escape").prevented).toBe(true);
      else pointer("pointercancel", 120, 140);
      expect([stop, body("a").getAttribute("x")]).toEqual([stop, "0"]);
      pointer("pointermove", 200, 200);
      pointer("pointerup", 200, 200);
      expect(events).toEqual([]);
      expect(group("a").getAttribute("aria-pressed")).toBe("true");
    }
  });

  it("takes a small move for a tap, and a finger has a larger limit than a mouse", () => {
    const { group, pointer, events, body } = live();
    for (const [pointerType, limit] of [["mouse", DRAG_THRESHOLD.fine], ["touch", DRAG_THRESHOLD.touch]] as const) {
      pointer("pointerdown", 100, 100, { pointerType }, group("a"));
      pointer("pointermove", 100 + limit - 1, 100, { pointerType });
      expect(body("a").getAttribute("x")).toBe("0");
      pointer("pointermove", 100 + limit, 100, { pointerType });
      expect(body("a").getAttribute("x")).toBe(String(limit * 2));
      pointer("pointercancel", 100, 100, { pointerType });
    }
    expect(events).toEqual([]);
  });

  it("resizes a shape from each corner, and the opposite corner stays", () => {
    const wants = { nw: { x: 20, y: 40, w: 140, h: 40 }, ne: { x: 0, y: 40, w: 180, h: 40 }, sw: { x: 20, y: 0, w: 140, h: 120 }, se: { x: 0, y: 0, w: 180, h: 120 } };
    for (const [corner, rect] of Object.entries(wants)) {
      const { drag, grip, tap, group, events, shape } = live();
      expect(grip(corner)).toBeUndefined();
      tap(group("a"));
      drag(grip(corner)!, [10, 20]);
      expect([corner, events.length]).toEqual([corner, 1]);
      expect(shape("a")).toMatchObject({ rect });
    }
  });

  it("stops the drag when the host changes the same shape or removes it, and goes on when an other shape changes", () => {
    const other = (id: string): Board => ({ ...BOARD, shapes: BOARD.shapes.map((s) => (s.id === id && s.kind !== "arrow" && s.kind !== "text" ? { ...s, rect: { ...s.rect, w: 60 } } : s)) });
    const cases: [string, Board, number][] = [
      ["same", other("a"), 0],
      ["gone", { ...BOARD, shapes: BOARD.shapes.filter((s) => s.id !== "a" && s.id !== "ab") }, 0],
      ["other", other("b"), 1],
    ];
    for (const [name, next, count] of cases) {
      const { drag, group, set, pointer, events } = live();
      drag(group("a"), [20, 40], "none");
      set(next);
      pointer("pointermove", 125, 140);
      pointer("pointerup", 120, 140);
      expect([name, events.length]).toEqual([name, count]);
    }
  });

  it("moves no shape of a locked layer and no shape of a read-only board: the drag moves the view", () => {
    for (const [props, id] of [[{}, "k"], [{ readOnly: true }, "a"]] as const) {
      const { drag, group, events, view } = live({ props });
      const before = view();
      drag(group(id), [20, 40]);
      expect(events).toEqual([]);
      expect(view()).toEqual([before[0] - 40, before[1] - 80, before[2], before[3]]);
    }
  });

  it("gives the drawing, and only the drawing, the rule touch-action none", () => {
    const rules = [...BOARD_CSS.matchAll(/([^{}\n]+)\{[^}]*touch-action:([^;}]+)/g)].map((m) => [m[1], m[2]]);
    expect(rules).toEqual([[".board-stage", "pan-x pan-y"], [".board-editable", "none"]]);
    expect(live().stage.getAttribute("class")).toContain("board-editable");
    expect(live({ props: { readOnly: true } }).stage.getAttribute("class")).not.toContain("board-editable");
  });

  it("works with a host that shows the new rows later", () => {
    const { drag, group, flush, events, shape, active, key } = live({ late: true });
    drag(group("a"), [20, 40]);
    flush();
    // The focus stays on the shape, so the keys go on.
    expect(active()).toBe(group("a"));
    key("ArrowRight");
    flush();
    expect(events).toHaveLength(2);
    expect(shape("a")).toMatchObject({ rect: { x: 40 + NUDGE.step, y: 80 } });
  });
});

describe("an arrow", () => {
  it("goes from shape to shape with a drag, with a draft and a mark at its end", () => {
    const { run, drag, group, pointer, events, stage, at } = live();
    run("tool:arrow").dispatch("click");
    drag(group("t"), [5, 5], "none");
    const over = at(20, 20);
    pointer("pointermove", ...over);
    expect(stage.byClass("board-draft")).toHaveLength(1);
    expect(stage.byClass("board-target")).toHaveLength(1);
    pointer("pointerup", ...over);
    expect(events).toEqual([{ op: "add", index: 5, shape: { id: "arrow-1", layer: "main", kind: "arrow", from: { shape: "t" }, to: { shape: "a" }, head: "arrow" } }]);
    expect(stage.byClass("board-draft")).toHaveLength(0);
    expect(group("arrow-1").getAttribute("aria-pressed")).toBe("true");
  });

  it("ends at a free point, and gives nothing for a drag inside one shape or with Escape", () => {
    const { run, drag, group, pointer, key, events, at } = live();
    run("tool:arrow").dispatch("click");
    pointer("pointerdown", ...at(10, 10), {}, group("a"));
    pointer("pointermove", ...at(100, 60));
    pointer("pointerup", ...at(100, 60));
    drag(group("a"), [90, 90], "none");
    key("Escape");
    pointer("pointerup", 190, 190);
    expect(events).toEqual([]);
    pointer("pointerdown", ...at(10, 10), {}, group("a"));
    pointer("pointermove", ...at(200, 150));
    pointer("pointerup", ...at(200, 150));
    expect(events).toMatchObject([{ op: "add", shape: { from: { shape: "a" }, to: { at: { x: 200, y: 150 } } } }]);
  });

  it("goes from shape to shape with the keyboard", () => {
    const { run, group, key, events, status } = live();
    run("tool:arrow").dispatch("click");
    key("Enter", {}, group("b"));
    expect(status()).toContain("Choose the end of the arrow.");
    key("Enter", {}, group("t"));
    expect(events).toMatchObject([{ op: "add", shape: { from: { shape: "b" }, to: { shape: "t" } } }]);
  });
});

describe("the commands of the chosen shape", () => {
  it("edits the text in place with all its lines, saves with Control and Enter, and gives the focus back", () => {
    const { tap, group, run, editor, key, events, active } = live();
    tap(group("b"));
    run("edit").dispatch("click");
    expect(active()).toBe(editor());
    expect(editor()!.value).toBe("Buy\nmilk");
    expect(editor()!.style["left"]).toMatch(/px$/);
    expect(group("b").getAttribute("class")).toContain("board-editing");
    editor()!.value = "Buy\nbread";
    key("Enter");
    expect(events).toEqual([]);
    key("Enter", { ctrlKey: true });
    expect(events).toEqual([{ op: "update", shape: { ...BOARD.shapes[1], text: "Buy\nbread" } }]);
    expect(editor()).toBeUndefined();
    expect(active()).toBe(group("b"));
  });

  it("opens the text with a double tap and with Enter on the chosen shape, but not with two slow taps", () => {
    const { tap, group, editor, key, events } = live();
    tap(group("a"), [100, 100], 1000);
    tap(group("a"), [100, 100], 2000);
    expect(editor()).toBeUndefined();
    tap(group("a"), [100, 100], 2200);
    expect(editor()!.value).toBe("Plan");
    editor()!.value = "Other";
    key("Escape", { isComposing: true });
    expect(editor()).toBeDefined();
    key("Escape");
    expect(editor()).toBeUndefined();
    expect(events).toEqual([]);
    key("Enter");
    expect(editor()).toBeDefined();
    tap(group("k"), [100, 100], 9000);
    tap(group("k"), [100, 100], 9100);
    expect(editor()).toBeUndefined();
  });

  it("saves the text when the editor loses the focus, and closes it with no change when its shape goes away", () => {
    const one = live();
    one.tap(one.group("t"));
    one.key("Enter");
    one.editor()!.value = "  ";
    one.editor()!.dispatch("blur");
    expect(one.events).toEqual([{ op: "remove", id: "t" }]);
    const two = live();
    two.tap(two.group("t"));
    two.key("Enter");
    two.editor()!.value = "Lost";
    two.set({ ...BOARD, shapes: BOARD.shapes.filter((s) => s.id !== "t") });
    expect(two.editor()).toBeUndefined();
    expect(two.events).toEqual([]);
  });

  it("keeps the pressed button in the page when the text of the editor is saved, so its click arrives", () => {
    const { tap, group, key, run, editor, events } = live();
    tap(group("b"));
    key("Enter");
    editor()!.value = "New";
    const pressed = run("color:blue");
    editor()!.dispatch("blur");
    expect(run("color:blue")).toBe(pressed);
    pressed.dispatch("click");
    expect(events.map((c) => (c.op === "update" && c.shape.kind === "note" ? [c.shape.text, c.shape.color] : c.op))).toEqual([["New", "yellow"], ["New", "blue"]]);
  });

  it("sets the color of a note, changes the paint order and removes the shape, each as a typed change", () => {
    const { tap, group, run, events, rows, host, stage, active } = live();
    tap(group("a"));
    expect(host.byClass("board-swatch")).toHaveLength(0);
    tap(group("b"));
    run("color:green").focus();
    run("color:green").dispatch("click");
    expect(run("color:green").getAttribute("aria-pressed")).toBe("true");
    expect(active()).toBe(run("color:green"));
    run("order:back").dispatch("click");
    expect(rows().shapes.map((s) => s.id)).toEqual(["b", "a", "ab", "t", "k"]);
    run("delete").focus();
    run("delete").dispatch("click");
    expect(events.map((c) => c.op)).toEqual(["update", "order", "remove", "remove"]);
    expect(rows().shapes.map((s) => s.id)).toEqual(["a", "t", "k"]);
    // The button went away with the choice, so the picture has the focus.
    expect(active()).toBe(stage);
    tap(group("k"));
    expect(run("delete")).toBeUndefined();
  });

  it("changes the order of the layers with the buttons of the list, from the front to the back", () => {
    const { host, run, rows, events } = live();
    const names = (): string[] => host.byClass("board-layers")[0]!.byTag("li").map((li) => li.byTag("span")[0]!.textContent);
    expect(names()).toEqual(["Lock (locked)", "Top", "Main"]);
    run("layer-down:main").dispatch("click");
    expect(events).toEqual([]);
    run("layer-up:main").dispatch("click");
    expect(names()).toEqual(["Lock (locked)", "Main", "Top"]);
    expect(rows().shapes.map((s) => s.id)).toEqual(["t", "a", "b", "ab", "k"]);
  });

  it("resizes the chosen shape with Alt and the arrow keys", () => {
    const { tap, group, key, shape } = live();
    tap(group("a"));
    key("ArrowRight", { altKey: true });
    key("ArrowUp", { altKey: true, shiftKey: true });
    expect(shape("a")).toMatchObject({ rect: { x: 0, y: 0, w: 160 + NUDGE.step, h: 80 - NUDGE.big } });
  });
});

describe("the undo and the redo", () => {
  it("takes back each step and makes it again, with the buttons and with the keys", () => {
    const { drag, group, run, key, shape, rows, tap, events } = live();
    expect(run("undo").getAttribute("aria-disabled")).toBe("true");
    run("undo").dispatch("click");
    expect(events).toEqual([]);
    drag(group("a"), [20, 40]);
    tap(group("b"));
    key("Delete");
    expect(rows().shapes).toHaveLength(3);
    run("undo").dispatch("click");
    expect(rows().shapes.map((s) => s.id)).toEqual(BOARD.shapes.map((s) => s.id));
    key("z", { ctrlKey: true }, group("a"));
    expect(shape("a")).toEqual(BOARD.shapes[0]);
    key("Z", { metaKey: true, shiftKey: true }, group("a"));
    expect(shape("a")).toMatchObject({ rect: { x: 40, y: 80 } });
    run("redo").dispatch("click");
    expect(rows().shapes).toHaveLength(3);
    expect(run("redo").getAttribute("aria-disabled")).toBe("true");
  });

  it("does not remove the newer work of an other person, and says so", () => {
    const { drag, group, run, set, rows, status, events } = live();
    drag(group("a"), [20, 40]);
    set({ ...rows(), shapes: rows().shapes.map((s) => (s.id === "a" && s.kind === "box" ? { ...s, text: "Theirs" } : s)) });
    run("undo").dispatch("click");
    expect(events).toHaveLength(1);
    expect(status()).toContain("the undo does not apply");
  });

  it("waits for the host before the next undo, so a fast second undo does not drop a step", () => {
    const { drag, group, run, flush, shape } = live({ late: true });
    drag(group("a"), [20, 40]);
    flush();
    drag(group("a"), [20, 0]);
    flush();
    run("undo").dispatch("click");
    run("undo").dispatch("click");
    flush();
    expect(shape("a")).toMatchObject({ rect: { x: 40, y: 80 } });
    run("undo").dispatch("click");
    expect(shape("a")).toEqual(BOARD.shapes[0]);
  });
});

describe("the view", () => {
  it("zooms and pans with the buttons and the keys, and Fit shows the whole board again", () => {
    const { run, view, key, stage, events } = live();
    const fit = view();
    run("zoom-in").dispatch("click");
    expect(view()[2]).toBeCloseTo(fit[2] / 1.25);
    run("zoom-out").dispatch("click");
    expect(view()[2]).toBeCloseTo(fit[2]);
    run("pan:right").dispatch("click");
    expect(view()[0]).toBeGreaterThan(fit[0]);
    run("fit").dispatch("click");
    expect(view()).toEqual(fit);
    key("+", {}, stage);
    key("ArrowDown", {}, stage);
    expect(view()[2]).toBeLessThan(fit[2]);
    key("0", {}, stage);
    expect(view()).toEqual(fit);
    expect(events).toEqual([]);
  });

  it("has the buttons of the view on a read-only board too", () => {
    const { run, view } = live({ props: { readOnly: true } });
    const fit = view();
    run("zoom-in").dispatch("click");
    expect(view()[2]).toBeLessThan(fit[2]);
  });

  it("zooms at the pointer with Control and the wheel, and leaves the plain wheel to the page until the board has the focus", () => {
    const { stage, view, at } = live();
    const fit = view();
    expect(stage.dispatch("wheel", { deltaX: 0, deltaY: 100, clientX: 50, clientY: 50 }).prevented).toBe(false);
    expect(view()).toEqual(fit);
    const place = at(40, 40);
    expect(stage.dispatch("wheel", { deltaX: 0, deltaY: -20, ctrlKey: true, clientX: place[0], clientY: place[1] }).prevented).toBe(true);
    expect(view()[2]).toBeLessThan(fit[2]);
    expect(at(40, 40)[0]).toBeCloseTo(place[0]);
    expect(at(40, 40)[1]).toBeCloseTo(place[1]);
    const near = view();
    stage.focus();
    expect(stage.dispatch("wheel", { deltaX: 0, deltaY: 10, clientX: 50, clientY: 50 }).prevented).toBe(true);
    expect(view()[1]).toBeGreaterThan(near[1]);
    expect(view()[2]).toBe(near[2]);
  });

  it("zooms with a pinch around its middle, and the pinch cancels the drag of the first finger", () => {
    const { group, pointer, view, events, body, at } = live();
    const fit = view();
    const touch = (pointerId: number): Record<string, unknown> => ({ pointerId, pointerType: "touch" });
    pointer("pointerdown", 100, 100, touch(1), group("a"));
    pointer("pointermove", 120, 100, touch(1));
    expect(body("a").getAttribute("x")).toBe("40");
    pointer("pointerdown", 180, 100, touch(2));
    expect(body("a").getAttribute("x")).toBe("0");
    const middle = at(0, 0);
    pointer("pointermove", 90, 100, touch(1));
    pointer("pointermove", 210, 100, touch(2));
    expect(view()[2]).toBeCloseTo(fit[2] / 2);
    expect(middle[0] - 150).toBeCloseTo((at(0, 0)[0] - 150) / 2);
    pointer("pointerup", 210, 100, touch(2));
    pointer("pointermove", 20, 20, touch(1));
    pointer("pointerup", 20, 20, touch(1));
    expect(view()[2]).toBeCloseTo(fit[2] / 2);
    expect(events).toEqual([]);
  });

  it("stays at its place when a change makes the board larger", () => {
    const { drag, group, view, run } = live();
    const before = view();
    drag(group("a"), [-300, -300]);
    expect(view()).toEqual(before);
    run("fit").dispatch("click");
    expect(view()[0]).toBeLessThan(before[0]);
  });
});

describe("the end and the telemetry of the gestures", () => {
  it("removes the listeners of the page and of the board when it goes away in a drag or with an open text", () => {
    const one = live();
    const root = one.host.byClass("board-view")[0]!;
    one.drag(one.group("a"), [20, 40], "none");
    expect(listenerCount(root)).toBeGreaterThan(0);
    one.mount.destroy();
    expect(listenerCount(root)).toBe(0);
    expect(one.events).toEqual([]);
    const two = live();
    two.tap(two.group("a"));
    two.key("Enter");
    const [editor, other] = [two.editor()!, two.host.byClass("board-view")[0]!];
    two.mount.destroy();
    expect(listenerCount(other) + listenerCount(editor)).toBe(0);
  });

  it("gives one span for a gesture with its outcome and its previews, and a metric point for each preview", () => {
    const spans: { name: string; attributes: BoardAttributes; ended: number }[] = [];
    const points: { name: string; attributes: BoardAttributes }[] = [];
    const telemetry: BoardTelemetry = {
      tracer: {
        startSpan: (name, start) => {
          const span = { name, attributes: { ...start?.attributes }, ended: 0 };
          spans.push(span);
          return { setAttributes: (a) => Object.assign(span.attributes, a), setStatus: () => undefined, recordException: () => undefined, end: () => void (span.ended += 1) };
        },
      },
      meter: {
        createCounter: (name) => ({ add: (_n, attributes) => void points.push({ name, attributes: { ...attributes } }) }),
        createHistogram: (name) => ({ record: (_n, attributes) => void points.push({ name, attributes: { ...attributes } }) }),
      },
    };
    const { drag, group, key, run } = live({ telemetry });
    drag(group("a"), [20, 40]);
    drag(group("a"), [20, 40], "none");
    key("Escape");
    run("zoom-in").dispatch("click");
    const gestures = spans.filter((s) => s.name === BOARD_GESTURE_SPAN);
    expect(gestures.map((s) => [s.attributes["board.gesture.kind"], s.attributes["board.gesture.outcome"], s.attributes["board.gesture.previews"], s.ended])).toEqual([["move", "done", 2, 1], ["move", "cancelled", 2, 1]]);
    const causes = points.filter((p) => p.name === BOARD_METRICS.renders).map((p) => p.attributes["board.render.cause"]);
    expect(causes.filter((c) => c === "preview")).toHaveLength(4);
    expect(causes.filter((c) => c === "view")).toHaveLength(1);
    // The renders that come many times in one second have no span.
    expect(spans.filter((s) => s.name === BOARD_RENDER_SPAN).every((s) => s.attributes["board.render.cause"] !== "preview" && s.attributes["board.render.cause"] !== "view")).toBe(true);
  });
});
