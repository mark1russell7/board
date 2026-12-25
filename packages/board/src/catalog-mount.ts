import type { Point, Rect } from "@mark1russell7/layout-contract";
import { isRecord } from "@mark1russell7/optional/read";
import {
  arrowsOf, BOARD_FORMAT, BOARD_LIMITS, emptyBoard, isShapeEnd, NOTE_COLORS, type ArrowEnd, type Board, type BoardFile, type BoardProblem, type BoardShape, type NoteColor,
} from "./document.ts";
import { applyChanges, diffBoards, type BoardChange } from "./changes.ts";
import { problemText, readBoard } from "./read.ts";
import {
  BOARD_LOG_ATTRIBUTES, BOARD_ROWS_MESSAGE, gestureTelemetry, renderTelemetry,
  type BoardGesture, type BoardLogger, type BoardRenderFacts, type BoardTelemetry, type BoardRenderCause,
} from "./catalog-telemetry.ts";
import {
  colorChanges, joinsItself, layerChanges, movedShape, orderChanges, removalOf, resizedShape, shapeAt, textChanges, type Corner, type OrderStep,
} from "./catalog-edit.ts";
import { drawingLayer, freshId, lockedShapes, routeOf, sceneOf, TEXT_FONT, type Scene } from "./catalog-geometry.ts";
import { boardHistory } from "./catalog-history.ts";
import { pointersOf, type Drag, type Pinch, type Press } from "./catalog-pointer.ts";
import { frameAt, PAN_STEP, panned, toBoard, toScreen, unitOf, zoomed, ZOOM_STEP, type ScreenSize } from "./catalog-viewport.ts";
import { BOARD_CLASS, BOARD_CSS, dataTable, describeShape, drawMarks, drawScene, makeIn, morph, redrawShapes, showFrame, type Drawn, type DrawLook, type Marks } from "./catalog-view.ts";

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
  /**
   * This function gives the address of the picture of a file, for example a `blob:` address of the bytes that the host read.
   * `path` is the JSON Pointer of the reference in the board, for example `/shapes/3/file`. A read through the board needs it.
   * With `undefined`, the board shows a frame with the words of the image. The host starts `update` when it has the address.
   */
  readonly fileUrl?: ((file: BoardFile, path: string) => string | undefined) | undefined;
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

/** The step of a key that moves or resizes a shape, in units of the board. `big` is the step with the key Shift. */
export const NUDGE = { step: 8, big: 40 } as const;

/** The size of a new box and of a new note, in units of the board. */
const NEW = { box: { w: 160, h: 80 }, note: { w: 120, h: 120 } } as const;

/** The longest time between two taps on one shape that open its text, in milliseconds. */
const DOUBLE_TAP = 400;

/** The smallest size of the text editor, in CSS pixels. A smaller font than 16 pixels makes some phones zoom the page. */
const EDITOR = { w: 96, h: 36, font: 16 } as const;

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
  readonly detail?: number;
  readonly deltaX?: number;
  readonly deltaY?: number;
  readonly deltaMode?: number;
  readonly key?: string;
  readonly shiftKey?: boolean;
  readonly altKey?: boolean;
  readonly ctrlKey?: boolean;
  readonly metaKey?: boolean;
  readonly isComposing?: boolean;
  preventDefault?(): void;
}

/** The live state of a gesture, before it is a change of the board. It is a shape at a new place or size, or an arrow with a loose end. */
type Ghost =
  | { readonly kind: "shape"; readonly start: BoardShape; readonly shape: BoardShape }
  | { readonly kind: "arrow"; readonly from: ArrowEnd; readonly to: ArrowEnd };

/** The words of the steps in the paint order, in the order of the tool bar. */
const ORDER_WORDS: readonly (readonly [OrderStep, string])[] = [["front", "To front"], ["forward", "Forward"], ["backward", "Backward"], ["back", "To back"]];

/** The steps of the pan buttons and of the arrow keys: the part of the picture that the view moves, to the right and down. */
const PAN: Readonly<Record<string, readonly [number, number]>> = { left: [-1, 0], up: [0, -1], down: [0, 1], right: [1, 0] };

/** The attributes of the tool bar. */
const BAR = { class: "board-bar", role: "toolbar", "aria-label": "Tools of the board" } as const;

const samePlace = (a: BoardShape, b: BoardShape): boolean => {
  const board = (shape: BoardShape): Board => ({ ...emptyBoard("Board"), shapes: [shape] });
  return diffBoards(board(a), board(b)).length === 0;
};

/**
 * This function puts a board in an element for a host of components. `BOARD_RECORD` names this function as the live component.
 *
 * - The rows are the document. The board keeps no copy that it changes: a change of a person is the event `change`, and the host stores it and starts `update`.
 * - A person drags a shape to move it, and drags a corner to resize it. The picture shows the drag live, and the end of the drag gives one event. Escape cancels it.
 * - A person draws an arrow from shape to shape with a drag, with two taps, or with the keys Tab and Enter.
 * - A double tap or the key Enter on the chosen shape opens its text in place. The tool bar has the color, the order, the removal, the undo and the redo.
 * - The arrow keys move the chosen shape, Alt and the arrow keys resize it, Delete removes it, and Escape lets it go.
 * - The wheel, a pinch, the buttons and the keys zoom and pan. The view follows the shapes until a person changes the view or the board.
 * - A hidden layer has no shape in the picture, and an editor does not change a shape of a locked layer.
 * - The colors follow the property `color-scheme` of the page, and the input `theme` sets it. A table of the shapes has the same data for a person who does not see the picture.
 */
export function mountBoard(element: HTMLElement, input: BoardMountInput): BoardMount {
  const page = element.ownerDocument;
  const make = makeIn(page);
  const render = renderTelemetry(input.telemetry);
  const history = boardHistory();
  const cleanups: (() => void)[] = [];
  const on = (target: EventTarget, type: string, listener: (event: never) => void, options?: AddEventListenerOptions): void => {
    target.addEventListener(type, listener as EventListener, options);
    cleanups.push(() => target.removeEventListener(type, listener as EventListener, options));
  };

  let look = lookOf(input.props);
  let rows: unknown = input.rows;
  let read: Read = readRows(rows, look.label);
  let tool: BoardTool = look.tools.includes("select") ? "select" : (look.tools[0] ?? "select");
  let selected: string | undefined;
  let pending: ArrowEnd | undefined;
  let notice = "";
  let scene: Scene | undefined;
  let drawn: Drawn = { shapes: new Map() };
  /** The part of the board that the person looks at. With no value, the view follows the shapes. */
  let view: Rect | undefined;
  let ghost: Ghost | undefined;
  /** The id of the shape whose text is in the editor. */
  let editing: string | undefined;
  /** The board of the last changes that the host did not answer with new rows yet. */
  let waiting: Board | undefined;
  let lastTap: { readonly id: string; readonly time: number } | undefined;

  const root = make.html("div", { class: BOARD_CLASS, ...(input.theme === undefined ? {} : { "data-theme": input.theme }) });
  const style = make.html("style");
  style.textContent = BOARD_CSS;
  const bar = make.html("div", BAR);
  const canvas = make.html("div", { class: "board-canvas" });
  const stage = make.svg("svg", { class: "board-stage", role: "img" });
  canvas.append(stage);
  const layerBox = make.html("div");
  const editor = make.html("textarea", { class: "board-editor", maxlength: BOARD_LIMITS.text });
  const lookBar = make.html("div", { class: "board-group board-look", role: "group", "aria-label": "View of the board" });
  const status = make.html("p", { class: "board-status", role: "status" });
  const detailsOf = (cls: string, words: string): readonly [HTMLElement, HTMLElement] => {
    const summary = make.html("summary");
    summary.textContent = words;
    return [make.html("details", { class: cls }, summary), summary];
  };
  const [layers] = detailsOf("board-layers", "Layers");
  layers.append(layerBox);
  const [details, summary] = detailsOf("board-data", "The shapes of the board as a table");
  root.append(style, bar, canvas, lookBar, status, layers, details);
  element.append(root);

  const editable = (): boolean => !look.readOnly && look.tools.length > 0;
  const board = (): Board | undefined => read.board;
  const shapeOf = (id: string | undefined): BoardShape | undefined => (id === undefined ? undefined : board()?.shapes.find((s) => s.id === id));
  const canChange = (id: string): boolean => {
    const b = board();
    return b !== undefined && editable() && !lockedShapes(b).has(id);
  };
  /** This function gives the chosen shape when a person can change it. */
  const chosenShape = (): BoardShape | undefined => {
    const shape = shapeOf(selected);
    return shape !== undefined && canChange(shape.id) ? shape : undefined;
  };

  // The view: the frame of the picture, and the points of the board and of the screen.
  const frame = (): Rect => view ?? scene?.frame ?? sceneOf(emptyBoard("Board")).frame;
  const sizeOf = (): ScreenSize => {
    const box = stage.getBoundingClientRect();
    return { w: box.width, h: box.height };
  };
  /** This function gives the place of a point of the window in the picture. A click with no place, for example of a screen reader, is the center. */
  const inPicture = (at: Partial<Point>): Point => {
    const box = stage.getBoundingClientRect();
    return at.x === undefined || at.y === undefined || box.width === 0 || box.height === 0 ? { x: box.width / 2, y: box.height / 2 } : { x: at.x - box.left, y: at.y - box.top };
  };
  const boardPoint = (at: Partial<Point>): Point => toBoard(inPicture(at), frame(), sizeOf());
  const rounded = (p: Point): Point => {
    const near = (v: number): number => Math.max(-BOARD_LIMITS.coordinate, Math.min(BOARD_LIMITS.coordinate, Math.round(v)));
    return { x: near(p.x), y: near(p.y) };
  };

  /** This function gives the value of an attribute of the element or of the nearest parent in the picture. */
  const attributeAt = (target: EventTarget | null, name: string): string | undefined => {
    let at = target as Element | null;
    while (at !== null && at !== stage) {
      const value = at.getAttribute?.(name);
      if (value !== null && value !== undefined) return value;
      at = at.parentElement;
    }
    return undefined;
  };
  const shapeIdOf = (target: EventTarget | null): string | undefined => attributeAt(target, "data-shape");

  const facts = (): BoardRenderFacts => {
    const b = board();
    return { state: b === undefined ? "fault" : b.shapes.length === 0 ? "empty" : "ready", marks: scene?.shapes.length ?? 0 };
  };
  /** This function gives the board of the picture: the document, with the shape of a gesture at its live place. */
  const shownBoard = (b: Board): Board => {
    const live = ghost;
    return live?.kind === "shape" ? { ...b, shapes: b.shapes.map((s) => (s.id === live.shape.id ? live.shape : s)) } : b;
  };
  const imageUrl: DrawLook["imageUrl"] = (shape) => input.fileUrl?.(shape.file, `/shapes/${board()?.shapes.findIndex((s) => s.id === shape.id) ?? -1}/file`);
  const drawLook = (): DrawLook => ({ selected, pending: pending !== undefined && isShapeEnd(pending) ? pending.shape : undefined, editable: editable(), editing, imageUrl });

  /** This function draws the marks over the shapes and puts the text editor at its shape. Both follow the view. */
  const drawOver = (): void => {
    const size = sizeOf();
    const unit = unitOf(frame(), size);
    const chosen = chosenShape();
    const box = chosen === undefined ? undefined : scene?.boxes.get(chosen.id);
    let marks: Marks = { corners: tool === "select" && editing === undefined && chosen !== undefined && (chosen.kind === "box" || chosen.kind === "note" || chosen.kind === "image") ? box : undefined };
    if (ghost?.kind === "arrow" && scene !== undefined) {
      const { from, to } = ghost;
      marks = {
        draft: joinsItself(from, to) ? undefined : routeOf({ id: "draft", layer: "draft", kind: "arrow", from, to, head: "arrow" }, scene.boxes, scene.outlines),
        target: isShapeEnd(to) && !joinsItself(from, to) ? scene.boxes.get(to.shape) : undefined,
      };
    }
    drawMarks(page, stage, marks, unit);
    if (editing === undefined) return;
    const shape = shapeOf(editing);
    const route = scene?.routes.get(editing);
    const place = scene?.boxes.get(editing) ?? (route === undefined ? undefined : { x: (route.from.x + route.to.x) / 2 - 60, y: (route.from.y + route.to.y) / 2 - 20, w: 120, h: 40 });
    if (shape === undefined || place === undefined) return;
    const at = toScreen(place, frame(), size);
    const w = Math.max(EDITOR.w, place.w / unit);
    const h = Math.max(EDITOR.h, place.h / unit);
    // The editor stays inside the picture, so a person sees it also when the shape is at the edge.
    const inside = (from: number, length: number, all: number): number => Math.max(0, Math.min(from, all - length));
    editor.style.left = `${inside(at.x, w, size.w)}px`;
    editor.style.top = `${inside(at.y, h, size.h)}px`;
    editor.style.width = `${w}px`;
    editor.style.height = `${h}px`;
    editor.style.fontSize = `${Math.max(EDITOR.font, (shape.kind === "text" ? TEXT_FONT[shape.size] : 14) / unit)}px`;
  };

  /** This function makes a button. `run` names the command and its argument, for example `color:pink`. */
  const button = (run: string, words: string, attributes: Readonly<Record<string, string>> = {}): HTMLElement => {
    const made = make.html("button", { type: "button", "data-run": run, ...attributes });
    if (attributes["class"] === undefined) made.textContent = words;
    return made;
  };
  const group = (words: string, ...buttons: HTMLElement[]): HTMLElement => make.html("div", { class: "board-group", role: "group", "aria-label": words }, ...buttons);
  const off = (is: boolean): Readonly<Record<string, string>> => (is ? { "aria-disabled": "true" } : {});

  /** This function gives the groups of the tool bar: the tools, the undo and the redo, and the commands of the chosen shape. */
  const barGroups = (): HTMLElement[] => {
    if (!editable()) return [];
    const { undo, redo } = history.counts();
    const chosen = board() === undefined ? undefined : chosenShape();
    const groups = [
      group("Tools", ...look.tools.map((name) => button(`tool:${name}`, TOOL_WORDS[name], { "data-tool": name, "aria-pressed": String(name === tool) }))),
      group("History", button("undo", "Undo", { "aria-keyshortcuts": "Control+Z", ...off(undo === 0) }), button("redo", "Redo", { "aria-keyshortcuts": "Control+Shift+Z", ...off(redo === 0) })),
    ];
    if (chosen === undefined) return groups;
    if (chosen.kind === "note") {
      groups.push(group("Color of the note", ...NOTE_COLORS.map((color) => button(`color:${color}`, color, { class: `board-swatch board-${color}`, "aria-label": color, title: color, "aria-pressed": String(color === chosen.color) }))));
    }
    groups.push(group(`Commands for ${describeShape(chosen)}`, button("edit", "Edit text"), ...ORDER_WORDS.map(([step, words]) => button(`order:${step}`, words)), button("delete", "Delete")));
    return groups;
  };

  /** This function gives the list of the layers, from the front to the back. */
  const layerList = (b: Board): HTMLElement => {
    const last = b.layers.length - 1;
    const items = b.layers.map((layer, i) => {
      const name = make.html("span");
      name.textContent = [layer.name, layer.hidden === true ? "(hidden)" : "", layer.locked === true ? "(locked)" : ""].filter((s) => s !== "").join(" ");
      return make.html(
        "li",
        undefined,
        name,
        button(`layer-up:${layer.id}`, "Up", { "aria-label": `Move the layer ${layer.name} to the front`, ...off(i === last) }),
        button(`layer-down:${layer.id}`, "Down", { "aria-label": `Move the layer ${layer.name} to the back`, ...off(i === 0) }),
      );
    });
    return make.html("ul", { "aria-label": "The layers, from the front to the back" }, ...items.reverse());
  };

  /** The buttons of the view. They do not change, so the board makes them one time. */
  lookBar.append(
    button("zoom-in", "+", { "aria-label": "Zoom in" }),
    button("zoom-out", "−", { "aria-label": "Zoom out" }),
    button("fit", "Fit", { "aria-label": "Fit the board" }),
    ...([["left", "←"], ["up", "↑"], ["down", "↓"], ["right", "→"]] as const).map(([side, words]) => button(`pan:${side}`, words, { "aria-label": `Look ${side}` })),
  );

  const focused = (): Element | null => ((root.getRootNode?.() as Document | undefined)?.activeElement ?? page.activeElement);

  /** This function draws the board, the tool bar, the layers and the table. It gives the facts of the render. */
  const draw = (): BoardRenderFacts => {
    const b = board();
    const state = facts().state;
    root.setAttribute("data-state", state);
    stage.setAttribute("class", ["board-stage", ...(editable() ? ["board-editable"] : []), ...(editable() && tool === "select" ? ["board-moves"] : [])].join(" "));
    stage.setAttribute("aria-label", look.label);
    stage.setAttribute("role", editable() ? "group" : "img");
    if (editable()) stage.setAttribute("tabindex", "0");
    else stage.removeAttribute("tabindex");
    // A command can replace its button. The new button of the same command gets the focus back.
    const old = focused();
    const held = old?.getAttribute?.("data-run") ?? undefined;
    // The same holds for a shape, so the keys go on after the host shows new rows.
    const heldShape = stage.contains(old) ? shapeIdOf(old) : undefined;
    if (b === undefined) {
      stage.replaceChildren();
      scene = undefined;
      drawn = { shapes: new Map() };
      details.replaceChildren(summary);
      layers.setAttribute("hidden", "");
      status.textContent = `The board has a problem: ${problemText(read.problems?.[0] ?? { path: [], problem: "is not a board" })}.`;
    } else {
      scene = sceneOf(shownBoard(b));
      showFrame(stage, frame());
      drawn = drawScene(page, stage, scene, drawLook());
      drawOver();
      details.replaceChildren(summary, dataTable(page, b));
      const listed = editable() && b.layers.length > 1;
      morph(layerBox, make.html("div", undefined, ...(listed ? [layerList(b)] : [])));
      if (listed) layers.removeAttribute("hidden");
      else layers.setAttribute("hidden", "");
      const count = b.shapes.length;
      const parts = [`${b.title}: ${count} ${count === 1 ? "shape" : "shapes"}.`];
      if (pending !== undefined) parts.push("Choose the end of the arrow.");
      if (notice !== "") parts.push(notice);
      status.textContent = parts.join(" ");
    }
    morph(bar, make.html("div", BAR, ...barGroups()));
    if ((held !== undefined || heldShape !== undefined) && !root.contains(old)) {
      const again = heldShape === undefined ? [...root.querySelectorAll<HTMLElement>("[data-run]")].find((made) => made.getAttribute("data-run") === held) : (drawn.shapes.get(heldShape) as SVGElement | undefined);
      if (again !== undefined && editable()) again.focus({ preventScroll: true });
      else if (editable()) (stage as SVGElement).focus({ preventScroll: true });
    }
    return facts();
  };

  const show = (cause: BoardRenderCause, focus?: string): void => {
    render(cause, draw);
    if (focus !== undefined) (drawn.shapes.get(focus) as SVGElement | undefined)?.focus?.({ preventScroll: true });
  };

  /** This function moves the view. It draws no shape again. */
  const lookAt = (next: Rect | undefined): void => {
    if (board() === undefined) return;
    view = next;
    render("view", () => {
      showFrame(stage, frame());
      drawOver();
      return facts();
    });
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

  /** This function gives each change to the host. The view stays where it is, so a new size of the board does not move the picture. */
  const emit = (changes: readonly BoardChange[]): void => {
    view = frame();
    waiting = board();
    for (const change of changes) input.emit("change", { change });
  };

  /** This function makes one step of the person from its changes. A step that gives a board with a problem does not go to the host. */
  const commit = (changes: readonly BoardChange[]): boolean => {
    const before = board();
    if (before === undefined || changes.length === 0) return false;
    const applied = applyChanges(before, changes);
    const after = applied.tag === "ok" ? readBoard(applied.value) : applied;
    if (after.tag === "err") {
      notice = `The board does not take this change: ${problemText(after.error[0] ?? { path: [], problem: "is not a board" })}.`;
      return false;
    }
    notice = "";
    history.record(before, after.value, changes);
    emit(changes);
    return true;
  };

  /** This function takes back the last step of the person, or makes it again. */
  const travel = (side: "undo" | "redo"): void => {
    const b = board();
    // Before the host answers the last changes, the board here is old. A step on it looks like a conflict.
    if (b === undefined || b === waiting || !editable() || history.counts()[side] === 0) return;
    const changes = side === "undo" ? history.undo(b) : history.redo(b);
    notice = changes === undefined ? `The board has a newer change, so the ${side} does not apply.` : "";
    if (changes !== undefined) emit(changes);
    show("select");
  };

  const NO_LAYER = "No layer is open: each layer is hidden or locked.";

  /** This function adds a shape of the tool at a point. It gives the id of the new shape. */
  const place = (kind: "box" | "note" | "text", point: Point): string | undefined => {
    const b = board();
    if (b === undefined) return undefined;
    const layer = drawingLayer(b);
    if (layer === undefined) {
      notice = NO_LAYER;
      return undefined;
    }
    const at = rounded(point);
    const id = freshId(b, kind);
    const shape: BoardShape =
      kind === "box"
        ? { id, layer, kind, rect: { x: Math.round(at.x - NEW.box.w / 2), y: Math.round(at.y - NEW.box.h / 2), ...NEW.box }, outline: "rounded" }
        : kind === "note"
          ? { id, layer, kind, rect: { x: Math.round(at.x - NEW.note.w / 2), y: Math.round(at.y - NEW.note.h / 2), ...NEW.note }, color: "yellow", text: "" }
          : { id, layer, kind, at, size: "medium", text: "Text" };
    return commit([{ op: "add", shape, index: b.shapes.length }]) ? id : undefined;
  };

  /** This function joins two ends with a new arrow, and it chooses the arrow. */
  const join = (from: ArrowEnd, to: ArrowEnd): void => {
    const b = board();
    pending = undefined;
    if (b === undefined) return;
    const layer = drawingLayer(b);
    if (layer === undefined) {
      notice = NO_LAYER;
      return;
    }
    const id = freshId(b, "arrow");
    if (commit([{ op: "add", shape: { id, layer, kind: "arrow", from, to, head: "arrow" }, index: b.shapes.length }])) selected = id;
  };

  /** This function gives the end of an arrow at a shape or at a point. An arrow is not an end, so its place is a free point. */
  const endAt = (id: string | undefined, at: Point): ArrowEnd => {
    const shape = shapeOf(id);
    return shape !== undefined && shape.kind !== "arrow" ? { shape: shape.id } : { at: rounded(at) };
  };

  /** This function starts the work of the tool on a shape or on a point. */
  const act = (id: string | undefined, at: Point): void => {
    if (tool === "select") {
      selected = id;
      notice = "";
    } else if (tool === "arrow") {
      const end = endAt(id, at);
      if (pending === undefined) pending = end;
      else if (!joinsItself(pending, end)) join(pending, end);
    } else {
      selected = place(tool, at);
    }
  };

  // The text of a shape, in place.
  const finishEdit = (save: boolean, refocus: boolean): void => {
    const id = editing;
    if (id === undefined) return;
    // The removal of the editor gives a blur event, so the edit ends before it.
    editing = undefined;
    const value = editor.value;
    editor.remove();
    const b = board();
    const shape = shapeOf(id);
    if (save && b !== undefined && shape !== undefined && canChange(id) && value !== (shape.text ?? "").replace(/\r\n?/g, "\n")) commit(textChanges(b, shape, value));
    show("select", refocus ? id : undefined);
    if (refocus && !drawn.shapes.has(id)) (stage as SVGElement).focus();
  };
  const startEdit = (id: string): void => {
    const shape = shapeOf(id);
    if (shape === undefined || !canChange(id) || !drawn.shapes.has(id)) return;
    selected = id;
    editing = id;
    notice = "Escape cancels the text. Control and Enter save it.";
    editor.value = shape.text ?? "";
    editor.setAttribute("aria-label", `Text of the shape ${describeShape(shape)}`);
    canvas.append(editor);
    show("select");
    editor.focus({ preventScroll: true });
    editor.select?.();
    notice = "";
  };
  on(editor, "blur", () => finishEdit(true, false));
  on(editor, "keydown", (event: Pointed) => {
    // The keys of an input method, for example for Japanese, choose a word and do not end the text.
    if (event.isComposing === true) return;
    const save = event.key === "Enter" && (event.ctrlKey === true || event.metaKey === true);
    if (!save && event.key !== "Escape") return;
    event.preventDefault?.();
    finishEdit(save, true);
  });

  const zoomBy = (factor: number, at?: Point): void => {
    const size = sizeOf();
    lookAt(zoomed(frame(), size, at ?? { x: size.w / 2, y: size.h / 2 }, factor));
  };
  const panTo = (side: string): void => {
    const step = PAN[side];
    if (step === undefined) return;
    const now = frame();
    lookAt({ ...now, x: now.x + step[0] * now.w * PAN_STEP, y: now.y + step[1] * now.h * PAN_STEP });
  };

  /** This function commits the changes that a command makes from the board and the chosen shape. */
  const change = (changes: (b: Board, shape: BoardShape) => readonly BoardChange[]): void => {
    const b = board();
    const shape = chosenShape();
    if (b !== undefined && shape !== undefined) commit(changes(b, shape));
    show("select");
  };
  const removeChosen = (): void => {
    const b = board();
    const shape = chosenShape();
    if (b === undefined || shape === undefined) return;
    if (commit(removalOf(b, shape.id))) selected = undefined;
    show("select");
  };
  const moveLayer = (id: string, by: 1 | -1): void => {
    const b = board();
    if (b !== undefined && editable()) commit(layerChanges(b, id, by));
    show("select");
  };

  /** The commands of the buttons, by name. The argument is the text after the colon. */
  const commands: Readonly<Record<string, (argument: string) => void>> = {
    tool: (name) => {
      tool = name as BoardTool;
      pending = undefined;
      notice = "";
      show("select");
    },
    undo: () => travel("undo"),
    redo: () => travel("redo"),
    edit: () => {
      if (selected !== undefined) startEdit(selected);
    },
    color: (color) => change((_b, shape) => colorChanges(shape, color as NoteColor)),
    order: (step) => change((b, shape) => orderChanges(b, shape.id, step as OrderStep)),
    delete: removeChosen,
    "layer-up": (id) => moveLayer(id, 1),
    "layer-down": (id) => moveLayer(id, -1),
    "zoom-in": () => zoomBy(ZOOM_STEP),
    "zoom-out": () => zoomBy(1 / ZOOM_STEP),
    fit: () => lookAt(undefined),
    pan: panTo,
  };
  on(root, "click", (event: Pointed) => {
    let at = event.target as Element | null;
    while (at !== null && at !== root) {
      const run = at.getAttribute?.("data-run");
      if (run !== null && run !== undefined) {
        const cut = run.indexOf(":");
        if (at.getAttribute("aria-disabled") !== "true") commands[cut < 0 ? run : run.slice(0, cut)]?.(cut < 0 ? "" : run.slice(cut + 1));
        return;
      }
      at = at.parentElement;
    }
  });

  // The gestures of the pointers.
  /** This function draws the live state of a gesture: the shape of the drag with its arrows, and the marks. */
  const preview = (): void =>
    render("preview", () => {
      const b = board();
      if (b !== undefined && ghost?.kind === "shape") {
        scene = sceneOf(shownBoard(b));
        redrawShapes(page, drawn, scene, drawLook(), new Set([ghost.shape.id, ...arrowsOf(b, ghost.shape.id).map((arrow) => arrow.id)]));
      }
      drawOver();
      return facts();
    });
  /** This function puts the telemetry around a drag. Each drag ends one time. */
  const gesture = (kind: BoardGesture, run: { move?: (at: Point) => void; end?: (at: Point) => void; cancel?: () => void }): Drag => {
    const record = gestureTelemetry(input.telemetry, kind);
    return {
      move(at) {
        if (run.move === undefined) return;
        record.preview();
        run.move(at);
      },
      end(at) {
        record.end("done");
        run.end?.(at);
      },
      cancel() {
        record.end("cancelled");
        run.cancel?.();
      },
    };
  };
  /** This function makes a drag that changes one shape: a move or a resize. The end of the drag gives one change. */
  const shapeDrag = (kind: "move" | "resize", start: BoardShape, press: Press, changed: (dx: number, dy: number) => BoardShape): Drag => {
    // The view does not follow the shape during a drag.
    view = frame();
    const origin = boardPoint(press.at);
    selected = start.id;
    pending = undefined;
    notice = "";
    show("select");
    const move = (at: Point): void => {
      const now = boardPoint(at);
      ghost = { kind: "shape", start, shape: changed(now.x - origin.x, now.y - origin.y) };
    };
    return gesture(kind, {
      move(at) {
        move(at);
        preview();
      },
      end(at) {
        move(at);
        const next = ghost?.kind === "shape" ? ghost.shape : start;
        ghost = undefined;
        if (!samePlace(start, next)) commit([{ op: "update", shape: next }]);
        show("select", start.id);
      },
      cancel() {
        ghost = undefined;
        show("select", start.id);
      },
    });
  };
  const arrowDrag = (press: Press): Drag => {
    const from = endAt(shapeIdOf(press.target), boardPoint(press.at));
    pending = undefined;
    selected = undefined;
    notice = "";
    show("select");
    const move = (at: Point): ArrowEnd => {
      const point = boardPoint(at);
      const to = endAt(scene === undefined ? undefined : shapeAt(scene, point), point);
      ghost = { kind: "arrow", from, to };
      return to;
    };
    return gesture("arrow", {
      move(at) {
        move(at);
        preview();
      },
      end(at) {
        const to = move(at);
        ghost = undefined;
        if (!joinsItself(from, to)) join(from, to);
        show("select");
      },
      cancel() {
        ghost = undefined;
        show("select");
      },
    });
  };
  const panDrag = (press: Press): Drag => {
    const [start, size] = [frame(), sizeOf()];
    return gesture("pan", {
      move: (at) => lookAt(panned(start, size, at.x - press.at.x, at.y - press.at.y)),
      cancel: () => lookAt(start),
    });
  };
  const pinchOf = (middle: Point): Pinch => {
    const [start, size, anchor] = [frame(), sizeOf(), boardPoint(middle)];
    const run = gesture("pinch", { move: () => undefined });
    return {
      move(at, ratio) {
        run.move(at);
        lookAt(frameAt(start, size, anchor, inPicture(at), unitOf(start, size) / ratio));
      },
      end: () => run.end(middle),
    };
  };
  const pointers = pointersOf(stage, {
    press: () => finishEdit(true, false),
    tap(press, at) {
      if (!editable() || board() === undefined) return;
      const id = shapeIdOf(press.target);
      const twice = tool === "select" && id !== undefined && lastTap?.id === id && press.time - lastTap.time <= DOUBLE_TAP;
      lastTap = id === undefined || twice ? undefined : { id, time: press.time };
      if (twice && canChange(id)) return startEdit(id);
      // A corner is over its shape, and a tap on it keeps the choice.
      if (tool !== "select" || attributeAt(press.target, "data-corner") === undefined) act(id, boardPoint(at));
      show("select", id);
      if (id === undefined) (stage as SVGElement).focus({ preventScroll: true });
    },
    drag(press) {
      if (press.middle || !editable() || board() === undefined) return panDrag(press);
      if (tool === "arrow") return arrowDrag(press);
      if (tool !== "select") {
        const kind = tool;
        return gesture("place", {
          end(at) {
            selected = place(kind, boardPoint(at));
            show("select");
          },
        });
      }
      const corner = attributeAt(press.target, "data-corner") as Corner | undefined;
      const chosen = chosenShape();
      if (corner !== undefined && chosen !== undefined) return shapeDrag("resize", chosen, press, (dx, dy) => resizedShape(chosen, corner, dx, dy));
      const shape = shapeOf(shapeIdOf(press.target));
      if (shape !== undefined && shape.kind !== "arrow" && canChange(shape.id)) return shapeDrag("move", shape, press, (dx, dy) => movedShape(shape, dx, dy));
      return panDrag(press);
    },
    pinch: pinchOf,
  });
  cleanups.push(() => pointers.destroy());

  // After a double tap with a finger, the browser sends a late mouse press. It must not take the focus from the open text.
  on(stage, "mousedown", (event: Pointed) => {
    if (editing !== undefined) event.preventDefault?.();
  });

  // A click with no press comes from a screen reader or a script.
  on(stage, "click", (event: Pointed) => {
    if (pointers.ownsClick(event) || !editable() || board() === undefined) return;
    const id = shapeIdOf(event.target);
    act(id, boardPoint({ x: event.clientX, y: event.clientY } as Partial<Point>));
    show("select", id);
  });

  // The wheel of a page scrolls the page. The board takes it for a zoom, or for a pan when the person works on the board.
  on(
    stage,
    "wheel",
    (event: Pointed) => {
      if (board() === undefined) return;
      const zoom = event.ctrlKey === true || event.metaKey === true;
      if (!zoom && !canvas.contains(focused())) return;
      event.preventDefault?.();
      const size = sizeOf();
      const line = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? size.h : 1;
      const [dx, dy] = [(event.deltaX ?? 0) * line, (event.deltaY ?? 0) * line];
      // One notch of a wheel gives approximately 100 pixels, and a pinch on a touch pad gives small steps.
      if (zoom) zoomBy(Math.exp(-Math.max(-50, Math.min(50, dy)) * 0.01), inPicture({ x: event.clientX, y: event.clientY } as Partial<Point>));
      else lookAt(panned(frame(), size, -dx, -dy));
    },
    { passive: false },
  );

  on(root, "keydown", (event: Pointed) => {
    if (event.target === editor || (event.ctrlKey !== true && event.metaKey !== true) || event.altKey === true) return;
    const key = event.key?.toLowerCase();
    const side = key === "y" || (key === "z" && event.shiftKey === true) ? "redo" : key === "z" ? "undo" : undefined;
    if (side === undefined || !editable()) return;
    event.preventDefault?.();
    travel(side);
  });

  on(stage, "keydown", (event: Pointed) => {
    if (!editable() || board() === undefined || event.key === undefined || event.ctrlKey === true || event.metaKey === true) return;
    const id = shapeIdOf(event.target);
    const stop = (): void => event.preventDefault?.();
    const chosen = shapeOf(selected);
    switch (event.key) {
      case "Enter":
      case " ": {
        stop();
        // The first Enter chooses the shape, and the second one opens its text.
        if (tool === "select" && event.key === "Enter" && id !== undefined && id === selected && canChange(id)) return startEdit(id);
        act(id, boardPoint({}));
        show("select", id);
        return;
      }
      case "Escape":
        stop();
        selected = undefined;
        pending = undefined;
        notice = "";
        show("select", id);
        return;
      case "Delete":
      case "Backspace":
        if (chosenShape() === undefined) return;
        stop();
        return removeChosen();
      case "+":
      case "=":
        stop();
        return zoomBy(ZOOM_STEP);
      case "-":
        stop();
        return zoomBy(1 / ZOOM_STEP);
      case "0":
        stop();
        return lookAt(undefined);
      case "ArrowLeft":
      case "ArrowRight":
      case "ArrowUp":
      case "ArrowDown": {
        const side = event.key.slice("Arrow".length).toLowerCase();
        if (chosen === undefined) {
          stop();
          return panTo(side);
        }
        if (chosen.kind === "arrow" || !canChange(chosen.id)) return;
        stop();
        const step = event.shiftKey === true ? NUDGE.big : NUDGE.step;
        const [dx, dy] = PAN[side]!.map((part) => part * step) as [number, number];
        const next = event.altKey === true ? resizedShape(chosen, "se", dx, dy) : movedShape(chosen, dx, dy);
        if (samePlace(chosen, next)) return;
        commit([{ op: "update", shape: next }]);
        show("select", id);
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
      // A gesture or an open text on a shape that changed or went away has no base any more, so it stops with no change.
      const start = ghost?.kind === "shape" ? ghost.start : undefined;
      const now = shapeOf(start?.id);
      if (!editable() || (start !== undefined && (now === undefined || !canChange(now.id) || !samePlace(start, now)))) pointers.cancel();
      if (editing !== undefined && (shapeOf(editing) === undefined || !canChange(editing))) finishEdit(false, false);
      if (pending !== undefined && isShapeEnd(pending) && shapeOf(pending.shape) === undefined) pending = undefined;
      show(changedRows ? "data" : "props");
    },
    destroy(): void {
      for (const cleanup of cleanups.splice(0)) cleanup();
      root.remove();
    },
  };
}
