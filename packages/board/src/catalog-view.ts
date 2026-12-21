/**
 * The picture of the board component: the style sheet, and the functions that draw a scene into an SVG element and a table.
 * The functions take the page as a parameter, so they work in each page. The style sheet follows the property `color-scheme`.
 */

import { isShapeEnd, type ArrowShape, type Board, type BoardShape } from "./document.ts";
import { headPoints, LINE_HEIGHT, linesOf, TEXT_FONT, type Scene } from "./catalog-geometry.ts";

const SVG = "http://www.w3.org/2000/svg";

/** The size of the head of an arrow, in units of the board. */
const HEAD = 12;

/** The class of the root element of the component. */
export const BOARD_CLASS = "board-view";

/**
 * The style sheet of the component, as text. The component puts it in its element, so a page needs no other file.
 * A page with a content security policy that refuses inline styles serves this text as a file.
 * The colors follow `color-scheme`, and the attribute `data-theme` of the root sets it. The layout works from 320 CSS pixels.
 */
export const BOARD_CSS: string = `
.board-view{color-scheme:light dark;--board-ink:light-dark(#1f2933,#e6e9ee);--board-paper:light-dark(#fff,#161a20);--board-grid:light-dark(#e4e7eb,#2a313a);--board-line:light-dark(#52606d,#aab4c0);--board-select:light-dark(#0b69c7,#6cb6ff);--board-yellow:light-dark(#fff1a8,#6f5f14);--board-pink:light-dark(#ffd1e0,#7a2a4a);--board-blue:light-dark(#cfe5ff,#244c7a);--board-green:light-dark(#cdf1d3,#235a31);--board-orange:light-dark(#ffddb8,#7a4a14);--board-purple:light-dark(#e1d4fb,#4b3580);display:flex;flex-direction:column;gap:8px;max-width:100%;color:var(--board-ink);font:14px/1.4 system-ui,sans-serif}
.board-view[data-theme="light"]{color-scheme:light}
.board-view[data-theme="dark"]{color-scheme:dark}
.board-bar{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
.board-bar button{min-height:36px;min-width:44px;padding:4px 10px;border:1px solid var(--board-line);border-radius:6px;background:var(--board-paper);color:inherit;font:inherit;cursor:pointer}
.board-bar button[aria-pressed="true"]{border-color:var(--board-select);box-shadow:inset 0 0 0 1px var(--board-select);font-weight:600}
.board-field{display:flex;flex:1 1 160px;gap:6px;align-items:center}
.board-field input{flex:1;min-width:0;min-height:36px;padding:4px 8px;border:1px solid var(--board-line);border-radius:6px;background:var(--board-paper);color:inherit;font:inherit}
.board-field[hidden]{display:none}
.board-stage{display:block;width:100%;height:auto;max-height:70vh;border:1px solid var(--board-grid);border-radius:6px;background:var(--board-paper);touch-action:manipulation}
.board-stage:focus-visible,.board-shape:focus-visible,.board-bar button:focus-visible,.board-field input:focus-visible{outline:2px solid var(--board-select);outline-offset:2px}
.board-body{fill:var(--board-paper);stroke:var(--board-line);stroke-width:2}
.board-note .board-body{stroke-width:1}
.board-yellow .board-body{fill:var(--board-yellow)}
.board-pink .board-body{fill:var(--board-pink)}
.board-blue .board-body{fill:var(--board-blue)}
.board-green .board-body{fill:var(--board-green)}
.board-orange .board-body{fill:var(--board-orange)}
.board-purple .board-body{fill:var(--board-purple)}
.board-label{fill:var(--board-ink);stroke:none;font-family:inherit}
.board-arrow-line{fill:none;stroke:var(--board-line);stroke-width:2}
.board-arrow-head{fill:var(--board-line);stroke:var(--board-line);stroke-width:1}
.board-hit{fill:none;stroke:transparent;stroke-width:16}
.board-selected .board-body,.board-pending .board-body{stroke:var(--board-select);stroke-width:3}
.board-selected .board-arrow-line,.board-pending .board-arrow-line{stroke:var(--board-select);stroke-width:3}
.board-status{margin:0;color:var(--board-ink)}
.board-data summary{cursor:pointer}
.board-data table{border-collapse:collapse;width:100%}
.board-data th,.board-data td{border:1px solid var(--board-grid);padding:2px 6px;text-align:left}
.board-view[data-state="fault"] .board-stage{display:none}
`;

/** The words of a kind of shape for a person. */
export const KIND_WORDS: Readonly<Record<BoardShape["kind"], string>> = { box: "Box", note: "Note", text: "Text", arrow: "Arrow" };

/** This function gives a short description of a shape for a person: its kind and its text. */
export function describeShape(shape: BoardShape): string {
  const text = shape.text?.trim();
  return text === undefined || text === "" ? KIND_WORDS[shape.kind] : `${KIND_WORDS[shape.kind]}: ${text}`;
}

/** The functions that make elements in a page. */
interface Make {
  readonly svg: (tag: string, attributes?: Readonly<Record<string, string | number>>, ...children: Element[]) => Element;
  readonly html: <K extends keyof HTMLElementTagNameMap>(tag: K, attributes?: Readonly<Record<string, string | number>>, ...children: (Element | string)[]) => HTMLElementTagNameMap[K];
}

/** This function gives the functions that make elements in a page. */
export function makeIn(page: Document): Make {
  const set = (element: Element, attributes: Readonly<Record<string, string | number>> | undefined): void => {
    for (const [key, value] of Object.entries(attributes ?? {})) element.setAttribute(key, String(value));
  };
  return {
    svg: (tag, attributes, ...children) => {
      const element = page.createElementNS(SVG, tag);
      set(element, attributes);
      if (children.length > 0) element.append(...children);
      return element;
    },
    html: (tag, attributes, ...children) => {
      const element = page.createElement(tag);
      set(element, attributes);
      if (children.length > 0) element.append(...children);
      return element;
    },
  };
}

/** The state of a board in the picture: what the person chose, and what an editor can change. */
export interface DrawLook {
  /** The id of the chosen shape. */
  readonly selected: string | undefined;
  /** The id of the shape that is the first end of an arrow that a person draws, if any. */
  readonly pending: string | undefined;
  /** True: the shapes are buttons that a person can choose with a pointer and a keyboard. */
  readonly editable: boolean;
}

/** The result of a draw: the element of each shape of the picture. */
export interface Drawn {
  readonly shapes: ReadonlyMap<string, Element>;
}

/** This function gives the text of a shape as the lines of an SVG text, for a point and an anchor. */
function textLines(make: Make, shape: BoardShape, x: number, top: number, font: number, anchor: "start" | "middle"): Element | undefined {
  const lines = linesOf(shape.text);
  if (lines.length === 0) return undefined;
  const text = make.svg("text", { class: "board-label", x, y: top, "font-size": font, "text-anchor": anchor, "dominant-baseline": "central" });
  lines.forEach((line, i) => {
    const row = make.svg("tspan", { x, dy: i === 0 ? 0 : font * LINE_HEIGHT });
    row.textContent = line;
    text.append(row);
  });
  return text;
}

/** This function draws the body of a box. */
function outlineOf(make: Make, shape: Extract<BoardShape, { kind: "box" | "note" }>): Element {
  const { x, y, w, h } = shape.rect;
  if (shape.kind === "box" && shape.outline === "ellipse") return make.svg("ellipse", { class: "board-body", cx: x + w / 2, cy: y + h / 2, rx: w / 2, ry: h / 2 });
  if (shape.kind === "box" && shape.outline === "diamond") {
    return make.svg("polygon", { class: "board-body", points: `${x + w / 2},${y} ${x + w},${y + h / 2} ${x + w / 2},${y + h} ${x},${y + h / 2}` });
  }
  const rounded = shape.kind === "box" && shape.outline === "rounded";
  return make.svg("rect", { class: "board-body", x, y, width: w, height: h, rx: rounded ? 12 : shape.kind === "note" ? 2 : 0 });
}

/** This function draws one arrow. An arrow with no route has no drawing. */
function arrowOf(make: Make, shape: ArrowShape, scene: Scene): Element[] {
  const route = scene.routes.get(shape.id);
  if (route === undefined) return [];
  const { from, to } = route;
  const parts: Element[] = [
    make.svg("line", { class: "board-hit", x1: from.x, y1: from.y, x2: to.x, y2: to.y }),
    make.svg("line", { class: "board-arrow-line", x1: from.x, y1: from.y, x2: to.x, y2: to.y }),
  ];
  if (shape.head === "arrow") parts.push(make.svg("polygon", { class: "board-arrow-head", points: headPoints(route, HEAD).map((p) => `${p.x},${p.y}`).join(" ") }));
  if (shape.head === "dot") parts.push(make.svg("circle", { class: "board-arrow-head", cx: to.x, cy: to.y, r: 4 }));
  const label = textLines(make, shape, (from.x + to.x) / 2, (from.y + to.y) / 2 - 8, 12, "middle");
  if (label !== undefined) parts.push(label);
  return parts;
}

/** This function draws one shape in a group. */
function shapeOf(make: Make, shape: BoardShape, scene: Scene, look: DrawLook): Element {
  const cls = ["board-shape", `board-${shape.kind}`];
  if (shape.kind === "note") cls.push(`board-${shape.color}`);
  if (shape.id === look.selected) cls.push("board-selected");
  if (shape.id === look.pending) cls.push("board-pending");
  const group = make.svg("g", { class: cls.join(" "), "data-shape": shape.id });
  if (look.editable) {
    group.setAttribute("tabindex", "0");
    group.setAttribute("role", "button");
    group.setAttribute("aria-label", describeShape(shape));
    group.setAttribute("aria-pressed", String(shape.id === look.selected));
  }
  switch (shape.kind) {
    case "box":
    case "note": {
      const { x, y, w, h } = shape.rect;
      group.append(outlineOf(make, shape));
      const label =
        shape.kind === "box" ? textLines(make, shape, x + w / 2, y + h / 2 - ((linesOf(shape.text).length - 1) * 14 * LINE_HEIGHT) / 2, 14, "middle") : textLines(make, shape, x + 8, y + 18, 14, "start");
      if (label !== undefined) group.append(label);
      break;
    }
    case "text": {
      const font = TEXT_FONT[shape.size];
      const label = textLines(make, shape, shape.at.x, shape.at.y + font / 2, font, "start");
      if (label !== undefined) group.append(label);
      break;
    }
    case "arrow":
      group.append(...arrowOf(make, shape, scene));
      break;
  }
  return group;
}

/** This function draws a scene into an SVG element. It replaces the content of the element, and it gives the element of each shape. */
export function drawScene(page: Document, svg: Element, scene: Scene, look: DrawLook): Drawn {
  const make = makeIn(page);
  const shapes = new Map<string, Element>();
  const groups: Element[] = [];
  for (const shape of scene.shapes) {
    // An arrow with no route has no drawing, so it has no group.
    if (shape.kind === "arrow" && !scene.routes.has(shape.id)) continue;
    const group = shapeOf(make, shape, scene, look);
    shapes.set(shape.id, group);
    groups.push(group);
  }
  const { x, y, w, h } = scene.frame;
  svg.setAttribute("viewBox", `${x} ${y} ${w} ${h}`);
  svg.replaceChildren(...groups);
  return { shapes };
}

/** This function makes the table of the data of a board, for a person who does not see the picture. */
export function dataTable(page: Document, board: Board): HTMLElement {
  const make = makeIn(page);
  const nameOf = (id: string): string => {
    const shape = board.shapes.find((s) => s.id === id);
    return shape === undefined ? id : describeShape(shape);
  };
  const layerName = (id: string): string => board.layers.find((l) => l.id === id)?.name ?? id;
  const row = (shape: BoardShape): HTMLElement => {
    const joined =
      shape.kind === "arrow" ? `from ${isShapeEnd(shape.from) ? nameOf(shape.from.shape) : "a point"} to ${isShapeEnd(shape.to) ? nameOf(shape.to.shape) : "a point"}` : "";
    const cells = [KIND_WORDS[shape.kind], [shape.kind === "arrow" ? joined : "", shape.text ?? ""].filter((s) => s !== "").join(": "), layerName(shape.layer)];
    return make.html("tr", undefined, ...cells.map((cell) => {
      const td = make.html("td");
      td.textContent = cell;
      return td;
    }));
  };
  const head = make.html("tr", undefined, ...["Kind", "Text", "Layer"].map((name) => {
    const th = make.html("th", { scope: "col" });
    th.textContent = name;
    return th;
  }));
  const caption = make.html("caption");
  caption.textContent = `The shapes of the board ${board.title}, from the back to the front.`;
  return make.html("table", undefined, caption, make.html("thead", undefined, head), make.html("tbody", undefined, ...board.shapes.map(row)));
}
