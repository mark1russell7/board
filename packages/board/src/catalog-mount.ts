import type { Point } from "@mark1russell7/layout-contract";
import { isRecord } from "@mark1russell7/optional/read";
import {
  BOARD_FORMAT, BOARD_LIMITS, emptyBoard, isShapeEnd, type ArrowEnd, type Board, type BoardProblem, type BoardShape,
} from "./document.ts";
import type { BoardChange } from "./changes.ts";
import { problemText, readBoard } from "./read.ts";
import {
  BOARD_LOG_ATTRIBUTES, BOARD_ROWS_MESSAGE, renderTelemetry, type BoardLogger, type BoardRenderFacts, type BoardTelemetry, type BoardRenderCause,
} from "./catalog-telemetry.ts";
import { drawingLayer, freshId, lockedShapes, sceneOf, type Scene } from "./catalog-geometry.ts";
import { BOARD_CLASS, BOARD_CSS, dataTable, drawScene, makeIn } from "./catalog-view.ts";

/** The tools of the board: choose and move a shape, or add a box, a note, a text or an arrow. */
export type BoardTool = "select" | "box" | "note" | "text" | "arrow";

/** The tools, in the order of the tool bar. */
export const BOARD_TOOLS: readonly BoardTool[] = ["select", "box", "note", "text", "arrow"];

const TOOL_WORDS: Readonly<Record<BoardTool, string>> = { select: "Select", box: "Box", note: "Note", text: "Text", arrow: "Arrow" };

/** The props of the board in a page document. Each prop is optional, and `BOARD_RECORD` has their JSON Schema. */
export interface BoardProps {
  /** The name of the board for a person who does not see it. */
  readonly label?: string | undefined;
  /** The tools in the tool bar. The default is each tool. */
  readonly tools?: readonly BoardTool[] | undefined;
  /** With `true`, the board has no tool bar, and a person cannot change it. */
  readonly readOnly?: boolean | undefined;
}

/** The payload of the event `change`: the typed change of the board that a person made. The host applies it with `applyChanges`. */
export interface BoardChanged {
  readonly change: BoardChange;
}

/** The input of `mountBoard`. It follows the type `MountInput` of the entry `/catalog` of `@mark1russell7/splay`. */
export interface BoardMountInput {
  readonly props?: BoardProps | null | undefined;
  /** The rows: one board document. A record with the fields `layers` and `shapes` and no `format` is a board too. */
  readonly rows?: unknown;
  /** This function gets each event of the board. The event `change` has a `BoardChanged`. */
  readonly emit: (event: "change", payload: BoardChanged) => void;
  /** The color scheme of the page at the mount. */
  readonly theme?: "light" | "dark" | undefined;
  /** The logger of the warnings about rows that the board cannot draw. With no logger, the warnings are lost. */
  readonly logger?: BoardLogger | undefined;
  /** The tracer and the meter of the page, for a span and the metrics of each render. With no telemetry, a render records nothing. */
  readonly telemetry?: BoardTelemetry | undefined;
}

/** A board that a host of components put in its page. */
export interface BoardMount {
  /** This function shows new rows and new props. A prop that the new props do not have gets its default again. */
  update(rows: unknown, props?: BoardProps | null): void;
  /** This function removes the board from the page, with its listeners. */
  destroy(): void;
}

/** The step of a key of the keyboard to move a shape, and the step with the key Shift, in units of the board. */
export const NUDGE = { step: 8, big: 40 } as const;

/** The size of a new box and of a new note, in units of the board. */
const NEW = { box: { w: 160, h: 80 }, note: { w: 120, h: 120 } } as const;

type Look = { readonly label: string; readonly tools: readonly BoardTool[]; readonly readOnly: boolean };

/** This function gives the full look of a set of props, so an absent prop replaces the prop before it. */
const lookOf = (props: BoardProps | null | undefined): Look => ({
  label: props?.label ?? "Drawing board",
  tools: props?.tools ?? BOARD_TOOLS,
  readOnly: props?.readOnly ?? false,
});

/** The result of `readRows`: a board, or the problems of the rows. */
export type Read = { readonly board: Board; readonly problems?: undefined } | { readonly board?: undefined; readonly problems: readonly BoardProblem[] };

/** This function gives the title of a board that has none: the label, cut to the limit of a title. */
const titleOf = (label: string): string => label.trim().slice(0, BOARD_LIMITS.title).trim() || "Board";

/**
 * This function reads the rows. No rows is an empty board.
 * The rows of the shape `board` have the arrays of the board and no format. Then the title comes from the rows or from the label.
 */
export function readRows(rows: unknown, label: string): Read {
  if (rows === null || rows === undefined) return { board: emptyBoard(titleOf(label)) };
  const value = isRecord(rows) && rows["format"] === undefined ? { format: BOARD_FORMAT, title: typeof rows["title"] === "string" ? rows["title"] : titleOf(label), ...rows } : rows;
  const read = readBoard(value);
  return read.tag === "ok" ? { board: read.value } : { problems: read.error };
}

const pathText = (path: readonly (string | number)[]): string => path.join(".");

/** The part of a DOM event that the board reads. */
interface Pointed {
  readonly target: EventTarget | null;
  readonly clientX?: number;
  readonly clientY?: number;
  readonly key?: string;
  readonly shiftKey?: boolean;
  preventDefault?(): void;
}

/**
 * This function puts a board in an element for a host of components. `BOARD_RECORD` names this function as the live component.
 *
 * - The rows are the document. The board keeps no copy that it changes: a change of a person is the event `change`, and the host stores it and starts `update`.
 * - A person chooses a shape with a pointer or with the keys Tab and Enter. The arrow keys move the chosen shape, Delete removes it, and Escape lets it go.
 * - A tool adds a shape at a click, or at the center of the picture with the key Enter on the picture.
 * - A hidden layer has no shape in the picture, and an editor does not change a shape of a locked layer.
 * - The colors follow the property `color-scheme` of the page, and the input `theme` sets it. A table of the shapes has the same data for a person who does not see the picture.
 */
export function mountBoard(element: HTMLElement, input: BoardMountInput): BoardMount {
  const page = element.ownerDocument;
  const make = makeIn(page);
  const render = renderTelemetry(input.telemetry);
  const cleanups: (() => void)[] = [];
  const on = (target: EventTarget, type: string, listener: (event: never) => void): void => {
    target.addEventListener(type, listener as EventListener);
    cleanups.push(() => target.removeEventListener(type, listener as EventListener));
  };

  let look = lookOf(input.props);
  let rows: unknown = input.rows;
  let read: Read = readRows(rows, look.label);
  let tool: BoardTool = look.tools.includes("select") ? "select" : (look.tools[0] ?? "select");
  let selected: string | undefined;
  let pending: ArrowEnd | undefined;
  let notice = "";
  let scene: Scene | undefined;
  let shapes: ReadonlyMap<string, Element> = new Map();

  const root = make.html("div", { class: BOARD_CLASS, ...(input.theme === undefined ? {} : { "data-theme": input.theme }) });
  const style = make.html("style");
  style.textContent = BOARD_CSS;
  const bar = make.html("div", { class: "board-bar", role: "toolbar", "aria-label": "Tools of the board" });
  const field = make.html("label", { class: "board-field" });
  const fieldName = make.html("span");
  fieldName.textContent = "Text of the shape";
  const text = make.html("input", { type: "text", maxlength: 2000 });
  field.append(fieldName, text);
  const stage = make.svg("svg", { class: "board-stage", role: "img" });
  const status = make.html("p", { class: "board-status", role: "status" });
  const details = make.html("details", { class: "board-data" });
  const summary = make.html("summary");
  summary.textContent = "The shapes of the board as a table";
  details.append(summary);
  root.append(style, bar, stage, status, details);
  element.append(root);

  const editable = (): boolean => !look.readOnly && look.tools.length > 0;
  const board = (): Board | undefined => read.board;
  const emit = (change: BoardChange): void => input.emit("change", { change });
  const shapeOf = (id: string | undefined): BoardShape | undefined => (id === undefined ? undefined : board()?.shapes.find((s) => s.id === id));
  const canChange = (id: string): boolean => {
    const b = board();
    return b !== undefined && !lockedShapes(b).has(id);
  };

  /** This function draws the board, the tool bar, the text field and the table. It gives the facts of the render. */
  const draw = (): BoardRenderFacts => {
    const b = board();
    root.setAttribute("data-state", b === undefined ? "fault" : b.shapes.length === 0 ? "empty" : "ready");
    stage.setAttribute("aria-label", look.label);
    stage.setAttribute("role", editable() ? "group" : "img");
    if (editable()) stage.setAttribute("tabindex", "0");
    else stage.removeAttribute("tabindex");
    if (b === undefined) {
      stage.replaceChildren();
      scene = undefined;
      shapes = new Map();
      details.replaceChildren(summary);
      status.textContent = `The board has a problem: ${problemText(read.problems?.[0] ?? { path: [], problem: "is not a board" })}.`;
    } else {
      scene = sceneOf(b);
      shapes = drawScene(page, stage, scene, { selected, pending: pending !== undefined && isShapeEnd(pending) ? pending.shape : undefined, editable: editable() }).shapes;
      details.replaceChildren(summary, dataTable(page, b));
      const count = b.shapes.length;
      const parts = [`${b.title}: ${count} ${count === 1 ? "shape" : "shapes"}.`];
      if (pending !== undefined) parts.push("Choose the end of the arrow.");
      if (notice !== "") parts.push(notice);
      status.textContent = parts.join(" ");
    }
    // The tool bar and the text field.
    bar.replaceChildren(
      ...(editable()
        ? look.tools.map((name) => {
            const button = make.html("button", { type: "button", "data-tool": name, "aria-pressed": String(name === tool) });
            button.textContent = TOOL_WORDS[name];
            return button;
          })
        : []),
    );
    const chosen = shapeOf(selected);
    const showText = editable() && chosen !== undefined && canChange(chosen.id);
    if (showText) {
      text.value = chosen.text ?? "";
      bar.append(field);
    }
    return { state: b === undefined ? "fault" : b.shapes.length === 0 ? "empty" : "ready", marks: scene?.shapes.length ?? 0 };
  };

  const show = (cause: BoardRenderCause, focus?: string): void => {
    render(cause, draw);
    if (focus !== undefined) (shapes.get(focus) as SVGElement | undefined)?.focus?.();
  };

  const warn = (): void => {
    if (read.problems === undefined) return;
    const first = read.problems[0];
    try {
      input.logger?.warn(BOARD_ROWS_MESSAGE, {
        [BOARD_LOG_ATTRIBUTES.path]: first === undefined ? "" : pathText(first.path),
        [BOARD_LOG_ATTRIBUTES.count]: String(read.problems.length),
      });
    } catch {
      // A logger that throws must not stop the board.
    }
  };

  // The tool bar: one listener for the buttons and one for the text field.
  on(bar, "click", (event: Pointed) => {
    let at = event.target as (Element & { parentElement: Element | null }) | null;
    while (at !== null && at !== (bar as Element)) {
      const name = at.getAttribute("data-tool") as BoardTool | null;
      if (name !== null) {
        tool = name;
        pending = undefined;
        notice = "";
        show("select");
        return;
      }
      at = at.parentElement as typeof at;
    }
  });
  on(text, "change", () => {
    const chosen = shapeOf(selected);
    if (chosen === undefined || !canChange(chosen.id)) return;
    const value = text.value;
    const next: BoardShape =
      chosen.kind === "box" || chosen.kind === "arrow"
        ? (({ text: _old, ...rest }) => (value === "" ? rest : { ...rest, text: value }))(chosen) as BoardShape
        : { ...chosen, text: value };
    emit({ op: "update", shape: next });
  });

  /** This function gives the id of the shape that holds an element of the picture. */
  const shapeIdOf = (target: EventTarget | null): string | undefined => {
    let at = target as Element | null;
    while (at !== null && at !== stage) {
      const id = at.getAttribute?.("data-shape");
      if (id !== null && id !== undefined) return id;
      at = at.parentElement;
    }
    return undefined;
  };

  /** This function gives a point of the board for the position of a pointer. */
  const pointOf = (event: Pointed): Point => {
    const frame = scene?.frame ?? { x: 0, y: 0, w: 320, h: 200 };
    const box = stage.getBoundingClientRect();
    if (box.width === 0 || box.height === 0 || event.clientX === undefined || event.clientY === undefined) return { x: frame.x + frame.w / 2, y: frame.y + frame.h / 2 };
    return { x: Math.round(frame.x + ((event.clientX - box.left) / box.width) * frame.w), y: Math.round(frame.y + ((event.clientY - box.top) / box.height) * frame.h) };
  };

  /** This function adds a shape of the tool at a point. */
  const place = (kind: "box" | "note" | "text", at: Point): string | undefined => {
    const b = board();
    if (b === undefined) return undefined;
    const layer = drawingLayer(b);
    if (layer === undefined) {
      notice = "No layer is open: each layer is hidden or locked.";
      return undefined;
    }
    notice = "";
    const id = freshId(b, kind);
    const shape: BoardShape =
      kind === "box"
        ? { id, layer, kind, rect: { x: Math.round(at.x - NEW.box.w / 2), y: Math.round(at.y - NEW.box.h / 2), ...NEW.box }, outline: "rounded" }
        : kind === "note"
          ? { id, layer, kind, rect: { x: Math.round(at.x - NEW.note.w / 2), y: Math.round(at.y - NEW.note.h / 2), ...NEW.note }, color: "yellow", text: "" }
          : { id, layer, kind, at: { x: Math.round(at.x), y: Math.round(at.y) }, size: "medium", text: "Text" };
    emit({ op: "add", shape, index: b.shapes.length });
    return id;
  };

  /** This function starts the work of the tool on a shape or on a point. It gives the id of the shape to focus. */
  const act = (id: string | undefined, at: Point): string | undefined => {
    const b = board();
    if (b === undefined) return undefined;
    if (tool === "select") {
      selected = id;
      notice = "";
      return id;
    }
    if (tool === "arrow") {
      const target = shapeOf(id);
      const end: ArrowEnd = target !== undefined && target.kind !== "arrow" ? { shape: target.id } : { at };
      if (pending === undefined) {
        pending = end;
        return id;
      }
      if (isShapeEnd(pending) && isShapeEnd(end) && pending.shape === end.shape) return id;
      const layer = drawingLayer(b);
      if (layer === undefined) {
        notice = "No layer is open: each layer is hidden or locked.";
        pending = undefined;
        return undefined;
      }
      const arrowId = freshId(b, "arrow");
      emit({ op: "add", shape: { id: arrowId, layer, kind: "arrow", from: pending, to: end, head: "arrow" }, index: b.shapes.length });
      pending = undefined;
      selected = arrowId;
      return undefined;
    }
    selected = place(tool, at);
    return undefined;
  };

  on(stage, "click", (event: Pointed) => {
    if (!editable() || board() === undefined) return;
    act(shapeIdOf(event.target), pointOf(event));
    show("select");
  });

  on(stage, "keydown", (event: Pointed) => {
    const b = board();
    if (!editable() || b === undefined || event.key === undefined) return;
    const id = shapeIdOf(event.target);
    const stop = (): void => event.preventDefault?.();
    const chosen = shapeOf(selected);
    switch (event.key) {
      case "Enter":
      case " ": {
        stop();
        const frame = scene?.frame ?? { x: 0, y: 0, w: 320, h: 200 };
        const focus = act(id, id === undefined ? { x: frame.x + frame.w / 2, y: frame.y + frame.h / 2 } : { x: 0, y: 0 });
        show("select", focus);
        return;
      }
      case "Escape":
        stop();
        selected = undefined;
        pending = undefined;
        notice = "";
        show("select");
        return;
      case "Delete":
      case "Backspace": {
        if (chosen === undefined || !canChange(chosen.id)) return;
        stop();
        // An arrow that ends at the shape goes first, so each change leaves a board with no dangling arrow.
        for (const s of b.shapes) if (s.kind === "arrow" && [s.from, s.to].some((end) => isShapeEnd(end) && end.shape === chosen.id)) emit({ op: "remove", id: s.id });
        emit({ op: "remove", id: chosen.id });
        selected = undefined;
        show("select");
        return;
      }
      case "ArrowLeft":
      case "ArrowRight":
      case "ArrowUp":
      case "ArrowDown": {
        if (chosen === undefined || chosen.kind === "arrow" || !canChange(chosen.id)) return;
        stop();
        const step = event.shiftKey === true ? NUDGE.big : NUDGE.step;
        const dx = event.key === "ArrowLeft" ? -step : event.key === "ArrowRight" ? step : 0;
        const dy = event.key === "ArrowUp" ? -step : event.key === "ArrowDown" ? step : 0;
        const moved: BoardShape =
          chosen.kind === "text" ? { ...chosen, at: { x: chosen.at.x + dx, y: chosen.at.y + dy } } : { ...chosen, rect: { ...chosen.rect, x: chosen.rect.x + dx, y: chosen.rect.y + dy } };
        emit({ op: "update", shape: moved });
        return;
      }
    }
  });

  warn();
  show("create");

  return {
    update(nextRows, nextProps): void {
      const changedRows = nextRows !== rows;
      rows = nextRows;
      look = lookOf(nextProps);
      if (!look.tools.includes(tool)) tool = look.tools.includes("select") ? "select" : (look.tools[0] ?? "select");
      read = readRows(rows, look.label);
      if (changedRows) warn();
      show(changedRows ? "data" : "props");
    },
    destroy(): void {
      for (const cleanup of cleanups.splice(0)) cleanup();
      root.remove();
    },
  };
}
