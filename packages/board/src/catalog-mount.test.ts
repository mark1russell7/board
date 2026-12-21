import { describe, expect, it } from "vitest";
import { fakeHost, listenerCount, type FakeElement } from "../test/fake-page.ts";
import { emptyBoard, type Board } from "./document.ts";
import { applyChanges, type BoardChange } from "./changes.ts";
import { mountBoard, NUDGE, type BoardMountInput, type BoardProps } from "./catalog-mount.ts";
import { BOARD_LOG_ATTRIBUTES, BOARD_METRICS, BOARD_RENDER_SPAN, BOARD_ROWS_MESSAGE, renderTelemetry, type BoardAttributes, type BoardTelemetry } from "./catalog-telemetry.ts";

const BOARD: Board = {
  ...emptyBoard("Week plan"),
  layers: [{ id: "main", name: "Main" }, { id: "back", name: "Back", hidden: true }, { id: "lock", name: "Lock", locked: true }],
  shapes: [
    { id: "plan", layer: "main", kind: "box", rect: { x: 0, y: 0, w: 160, h: 80 }, outline: "rounded", text: "Plan" },
    { id: "milk", layer: "main", kind: "note", rect: { x: 240, y: 0, w: 120, h: 120 }, color: "yellow", text: "Buy milk" },
    { id: "link", layer: "main", kind: "arrow", from: { shape: "plan" }, to: { shape: "milk" }, head: "arrow" },
    { id: "ghost", layer: "back", kind: "text", at: { x: 0, y: 300 }, size: "small", text: "Hidden words" },
    { id: "fixed", layer: "lock", kind: "box", rect: { x: 0, y: 200, w: 80, h: 40 }, outline: "rect", text: "Fixed" },
  ],
};

function mounted(options: { props?: BoardProps | null; rows?: unknown; theme?: "light" | "dark"; logger?: BoardMountInput["logger"]; telemetry?: BoardTelemetry } = {}) {
  const host = fakeHost();
  const events: BoardChange[] = [];
  const mount = mountBoard(host as unknown as HTMLElement, {
    props: options.props ?? null,
    rows: "rows" in options ? options.rows : BOARD,
    theme: options.theme,
    logger: options.logger,
    telemetry: options.telemetry,
    emit: (event, payload) => {
      expect(event).toBe("change");
      events.push(payload.change);
    },
  });
  const stage = host.byClass("board-stage")[0]!;
  const group = (id: string): FakeElement => stage.find((e) => e.getAttribute("data-shape") === id)[0]!;
  const tool = (name: string): FakeElement => host.find((e) => e.getAttribute("data-tool") === name)[0]!;
  return { host, events, mount, stage, group, tool, status: () => host.byClass("board-status")[0]!.textContent };
}

describe("mountBoard", () => {
  it("draws the shapes of the visible layers, with a table of all the shapes", () => {
    const { host, stage, group, status } = mounted({ props: { label: "The week" } });
    const root = host.byClass("board-view")[0]!;
    expect(root.getAttribute("data-state")).toBe("ready");
    expect(stage.getAttribute("aria-label")).toBe("The week");
    expect(stage.children.map((c) => (c as FakeElement).getAttribute("data-shape"))).toEqual(["plan", "milk", "link", "fixed"]);
    expect(group("milk").getAttribute("class")).toContain("board-yellow");
    expect(group("plan").textContent).toBe("Plan");
    expect(status()).toBe("Week plan: 5 shapes.");
    // The table has each shape, also the shape of the hidden layer, with its layer.
    const rows = host.byTag("tbody")[0]!.byTag("tr").map((tr) => tr.byTag("td").map((td) => td.textContent));
    expect(rows).toEqual([
      ["Box", "Plan", "Main"],
      ["Note", "Buy milk", "Main"],
      ["Arrow", "from Box: Plan to Note: Buy milk", "Main"],
      ["Text", "Hidden words", "Back"],
      ["Box", "Fixed", "Lock"],
    ]);
  });

  it("follows the theme of the page, and sets the scheme when the host names a theme", () => {
    expect(mounted({ theme: "dark" }).host.byClass("board-view")[0]!.getAttribute("data-theme")).toBe("dark");
    expect(mounted().host.byClass("board-view")[0]!.getAttribute("data-theme")).toBeNull();
    const css = mounted().host.byTag("style")[0]!.textContent;
    expect(css).toContain("light-dark(");
  });

  it("shows an empty board for no rows, and uses the label as its title", () => {
    const { host, status } = mounted({ rows: null, props: { label: "Sketch" } });
    expect(host.byClass("board-view")[0]!.getAttribute("data-state")).toBe("empty");
    expect(status()).toBe("Sketch: 0 shapes.");
  });

  it("reads the arrays of the shape board with no format", () => {
    const { host } = mounted({ rows: { layers: BOARD.layers, shapes: BOARD.shapes } });
    expect(host.byClass("board-view")[0]!.getAttribute("data-state")).toBe("ready");
  });

  it("draws no tool bar and no focus stop for a read-only board, and ignores a click", () => {
    const { host, stage, group, events } = mounted({ props: { readOnly: true } });
    expect(host.byClass("board-bar")[0]!.children).toHaveLength(0);
    expect(stage.getAttribute("tabindex")).toBeNull();
    expect(stage.getAttribute("role")).toBe("img");
    expect(group("plan").getAttribute("tabindex")).toBeNull();
    group("plan").dispatch("click");
    stage.dispatch("keydown", { key: "Delete" });
    expect(events).toEqual([]);
  });

  it("puts a button in the tool bar for each tool of the props, and marks the pressed one", () => {
    const { host, tool } = mounted({ props: { tools: ["box", "arrow"] } });
    expect(host.byTag("button").map((b) => b.textContent)).toEqual(["Box", "Arrow"]);
    expect(tool("box").getAttribute("aria-pressed")).toBe("true");
    tool("arrow").dispatch("click");
    expect(tool("arrow").getAttribute("aria-pressed")).toBe("true");
    expect(tool("box").getAttribute("aria-pressed")).toBe("false");
  });

  it("adds a shape of the tool at a click as a typed change that the board applies", () => {
    const { events, stage, tool } = mounted({ rows: BOARD });
    tool("box").dispatch("click");
    stage.dispatch("click", { clientX: 100, clientY: 100 });
    tool("note").dispatch("click");
    stage.dispatch("click", { clientX: 100, clientY: 100 });
    tool("text").dispatch("click");
    stage.dispatch("click", { clientX: 100, clientY: 100 });
    expect(events.map((c) => c.op)).toEqual(["add", "add", "add"]);
    const added = events.map((c) => (c.op === "add" ? c.shape : undefined));
    expect(added.map((s) => s?.id)).toEqual(["box-1", "note-1", "text-1"]);
    expect(added.map((s) => s?.layer)).toEqual(["main", "main", "main"]);
    const applied = applyChanges(BOARD, events);
    expect(applied.tag).toBe("ok");
  });

  it("joins two shapes with an arrow, and a free point is an end", () => {
    const { events, stage, group, tool, status } = mounted();
    tool("arrow").dispatch("click");
    group("plan").dispatch("click");
    expect(status()).toContain("Choose the end of the arrow.");
    // The same shape twice makes no arrow.
    group("plan").dispatch("click");
    expect(events).toEqual([]);
    stage.dispatch("click", { clientX: 5, clientY: 6 });
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ op: "add", shape: { kind: "arrow", from: { shape: "plan" }, to: { at: expect.any(Object) }, head: "arrow", layer: "main" } });
    expect(applyChanges(BOARD, events).tag).toBe("ok");
  });

  it("refuses to add a shape when each layer is hidden or locked, and says so", () => {
    const rows = { ...BOARD, layers: [{ id: "main", name: "Main", locked: true }], shapes: [] };
    const { events, stage, tool, status } = mounted({ rows });
    tool("box").dispatch("click");
    stage.dispatch("click", { clientX: 1, clientY: 1 });
    expect(events).toEqual([]);
    expect(status()).toContain("No layer is open");
  });

  it("chooses a shape with the keys Enter and Tab, moves it with the arrow keys and removes it with Delete", () => {
    const { events, stage, group, host } = mounted();
    group("plan").dispatch("keydown", { key: "Enter" });
    expect(group("plan").getAttribute("aria-pressed")).toBe("true");
    expect(group("plan").getAttribute("class")).toContain("board-selected");
    // The new group of the shape has the focus again after the render.
    expect(host.byClass("board-view")[0]!.ownerDocument.activeElement).toBe(group("plan"));
    stage.dispatch("keydown", { key: "ArrowRight" });
    stage.dispatch("keydown", { key: "ArrowUp", shiftKey: true });
    expect(events).toEqual([
      { op: "update", shape: { ...BOARD.shapes[0], rect: { x: NUDGE.step, y: 0, w: 160, h: 80 } } },
      { op: "update", shape: { ...BOARD.shapes[0], rect: { x: 0, y: -NUDGE.big, w: 160, h: 80 } } },
    ]);
    events.length = 0;
    const key = stage.dispatch("keydown", { key: "Delete" });
    expect(key.prevented).toBe(true);
    // The arrow that ends at the shape goes first, so the board stays valid.
    expect(events).toEqual([{ op: "remove", id: "link" }, { op: "remove", id: "plan" }]);
    expect(applyChanges(BOARD, events).tag).toBe("ok");
    // Nothing is chosen after the removal.
    stage.dispatch("keydown", { key: "Delete" });
    expect(events).toHaveLength(2);
  });

  it("moves a text shape and lets go of the choice with Escape", () => {
    const rows = { ...BOARD, layers: [{ id: "main", name: "Main" }], shapes: [{ id: "t", layer: "main", kind: "text", at: { x: 1, y: 2 }, size: "small", text: "Hi" }] };
    const { events, stage, group } = mounted({ rows });
    group("t").dispatch("click");
    stage.dispatch("keydown", { key: "ArrowLeft" });
    expect(events).toEqual([{ op: "update", shape: { ...rows.shapes[0], at: { x: 1 - NUDGE.step, y: 2 } } }]);
    stage.dispatch("keydown", { key: "Escape" });
    stage.dispatch("keydown", { key: "ArrowLeft" });
    expect(events).toHaveLength(1);
  });

  it("does not change a shape of a locked layer, and does not move an arrow", () => {
    const { events, stage, group } = mounted();
    group("fixed").dispatch("click");
    expect(group("fixed").getAttribute("aria-pressed")).toBe("true");
    stage.dispatch("keydown", { key: "ArrowRight" });
    stage.dispatch("keydown", { key: "Delete" });
    group("link").dispatch("click");
    stage.dispatch("keydown", { key: "ArrowRight" });
    expect(events).toEqual([]);
    expect(stage.getAttribute("role")).toBe("group");
  });

  it("gives the text of the chosen shape in a field, and gives a change when the field changes", () => {
    const { events, host, group } = mounted();
    expect(host.byTag("input")).toHaveLength(0);
    group("plan").dispatch("click");
    const input = host.byTag("input")[0]!;
    expect(input.value).toBe("Plan");
    input.value = "Week";
    input.dispatch("change");
    input.value = "";
    input.dispatch("change");
    expect(events).toEqual([
      { op: "update", shape: { ...BOARD.shapes[0], text: "Week" } },
      { op: "update", shape: (({ text: _t, ...rest }) => rest)(BOARD.shapes[0] as Extract<Board["shapes"][number], { kind: "box" }>) },
    ]);
    group("fixed").dispatch("click");
    expect(host.byTag("input")).toHaveLength(0);
  });

  it("places a shape at the center of the picture with the key Enter on the picture", () => {
    const { events, stage, tool } = mounted({ rows: { ...BOARD, shapes: [] } });
    tool("note").dispatch("click");
    stage.dispatch("keydown", { key: "Enter" });
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ op: "add", index: 0, shape: { kind: "note", id: "note-1" } });
  });

  it("gives a log record and a visible problem for wrong rows, and draws again with good rows", () => {
    const warnings: [string, Readonly<Record<string, string>>][] = [];
    const bad = { ...BOARD, shapes: [{ id: "a", layer: "nowhere", kind: "box", rect: { x: 0, y: 0, w: 40, h: 40 }, outline: "rect" }] };
    const { host, mount, status } = mounted({ rows: bad, logger: { warn: (m, a) => warnings.push([m, a]) } });
    expect(host.byClass("board-view")[0]!.getAttribute("data-state")).toBe("fault");
    expect(status()).toContain("The board has a problem");
    expect(warnings).toHaveLength(1);
    expect(warnings[0]![0]).toBe(BOARD_ROWS_MESSAGE);
    expect(warnings[0]![1][BOARD_LOG_ATTRIBUTES.path]).toBe("shapes.0.layer");
    mount.update("not a board");
    expect(warnings).toHaveLength(2);
    mount.update(BOARD);
    expect(host.byClass("board-view")[0]!.getAttribute("data-state")).toBe("ready");
    expect(warnings).toHaveLength(2);
  });

  it("does not crash for rows of a wrong type, or for a logger that throws", () => {
    for (const rows of [42, "x", [], { format: "board/9" }, { layers: 3, shapes: "a" }]) {
      expect(() =>
        mounted({
          rows,
          logger: {
            warn: () => {
              throw new Error("log");
            },
          },
        }),
      ).not.toThrow();
    }
  });

  it("gives a prop that the new props lack its default again, and picks a tool that exists", () => {
    const { host, mount, tool } = mounted({ props: { tools: ["box"], readOnly: true, label: "Old" } });
    expect(host.byTag("button")).toHaveLength(0);
    mount.update(BOARD, {});
    expect(host.byTag("button")).toHaveLength(5);
    // The chosen tool stays when the new props still have it.
    expect(tool("box").getAttribute("aria-pressed")).toBe("true");
    mount.update(BOARD, { tools: ["arrow"] });
    expect(tool("arrow").getAttribute("aria-pressed")).toBe("true");
    expect(host.byClass("board-stage")[0]!.getAttribute("aria-label")).toBe("Drawing board");
  });

  it("removes each node and each listener when it is destroyed", () => {
    const { host, mount, stage, tool, events } = mounted();
    const root = host.byClass("board-view")[0]!;
    const box = tool("box");
    expect(listenerCount(root)).toBeGreaterThan(0);
    mount.destroy();
    expect(host.children).toHaveLength(0);
    expect(listenerCount(root)).toBe(0);
    stage.dispatch("keydown", { key: "Enter" });
    box.dispatch("click");
    stage.dispatch("click");
    expect(events).toEqual([]);
  });
});

/** A tracer and a meter that keep what the board gives them. */
function fakeTelemetry() {
  const spans: { name: string; attributes: BoardAttributes; status?: { code: number; message?: string }; exceptions: unknown[]; ended: boolean }[] = [];
  const points: { name: string; value: number; attributes: BoardAttributes }[] = [];
  const telemetry: BoardTelemetry = {
    tracer: {
      startSpan: (name, options) => {
        const span: (typeof spans)[number] = { name, attributes: { ...options?.attributes }, exceptions: [], ended: false };
        spans.push(span);
        return {
          setAttributes: (a) => void Object.assign(span.attributes, a),
          setStatus: (status) => void (span.status = status),
          recordException: (e) => void span.exceptions.push(e),
          end: () => void (span.ended = true),
        };
      },
    },
    meter: {
      createCounter: (name) => ({ add: (value, attributes) => void points.push({ name, value, attributes: { ...attributes } }) }),
      createHistogram: (name) => ({ record: (value, attributes) => void points.push({ name, value, attributes: { ...attributes } }) }),
    },
  };
  return { telemetry, spans, points };
}

describe("the telemetry of the board", () => {
  it("gives a span and a metric point for each render, with the cause, the state and the count of the shapes", () => {
    const { telemetry, spans, points } = fakeTelemetry();
    const { mount, group } = mounted({ telemetry });
    expect(spans).toHaveLength(1);
    expect(spans[0]).toMatchObject({ name: BOARD_RENDER_SPAN, ended: true, attributes: { "board.render.cause": "create", "board.render.state": "ready", "board.render.marks": 4 } });
    mount.update({ ...BOARD, shapes: [] });
    group("plan");
    mount.update({ ...BOARD, shapes: [] }, { readOnly: true });
    expect(spans.map((s) => [s.attributes["board.render.cause"], s.attributes["board.render.state"]])).toEqual([["create", "ready"], ["data", "empty"], ["data", "empty"]]);
    const renders = points.filter((p) => p.name === BOARD_METRICS.renders);
    const durations = points.filter((p) => p.name === BOARD_METRICS.duration);
    expect(renders).toHaveLength(3);
    expect(durations).toHaveLength(3);
    expect(renders[0]).toMatchObject({ value: 1, attributes: { "board.render.cause": "create", "board.render.state": "ready" } });
    expect(durations.every((p) => p.value >= 0)).toBe(true);
  });

  it("gives a render for a new choice, and a state fault for wrong rows", () => {
    const { telemetry, spans } = fakeTelemetry();
    const { group, mount } = mounted({ telemetry });
    group("plan").dispatch("click");
    mount.update(7);
    expect(spans.map((s) => [s.attributes["board.render.cause"], s.attributes["board.render.state"]])).toEqual([["create", "ready"], ["select", "ready"], ["data", "fault"]]);
  });

  it("holds no title and no text of a board in a signal", () => {
    const { telemetry, spans, points } = fakeTelemetry();
    mounted({ telemetry, props: { label: "Private label 91" }, rows: { ...BOARD, title: "Private title 91" } });
    const all = JSON.stringify([spans, points]);
    expect(all).not.toContain("91");
    expect(all).not.toContain("Buy milk");
  });

  it("records an error of a render on the span and the metric, and throws it again", () => {
    const { telemetry, spans, points } = fakeTelemetry();
    const render = renderTelemetry(telemetry);
    expect(() =>
      render("data", () => {
        throw new TypeError("broken");
      }),
    ).toThrow("broken");
    expect(spans[0]).toMatchObject({ status: { code: 2, message: "broken" }, ended: true, attributes: { "error.type": "TypeError" } });
    expect(points.map((p) => p.attributes["error.type"])).toEqual(["TypeError", "TypeError"]);
  });

  it("does not stop the board when the telemetry throws, and records nothing with no telemetry", () => {
    const broken: BoardTelemetry = {
      tracer: {
        startSpan: () => {
          throw new Error("tracer");
        },
      },
      meter: {
        createCounter: () => {
          throw new Error("meter");
        },
        createHistogram: () => {
          throw new Error("meter");
        },
      },
    };
    expect(mounted({ telemetry: broken }).host.byClass("board-view")[0]!.getAttribute("data-state")).toBe("ready");
    expect(mounted({ telemetry: {} }).host.byClass("board-view")[0]!.getAttribute("data-state")).toBe("ready");
  });
});
