/**
 * The component record of the drawing board, for the entry `/catalog` of `@mark1russell7/splay`. It is plain data.
 * It accepts the shape `board`: one board document, with its layers and its shapes (`BOARD_SHAPE`).
 * The host serves the files of `dist/` of this package below `/shared/board/`. A host with a different address changes `module.href`.
 */

/**
 * The shape `board` for the registry of shapes of splay: the two arrays of a board document, `layers` and `shapes`.
 * The registry of splay has no such shape yet. A check of this record gives the registry `[...SHAPES, BOARD_SHAPE]`.
 * The shape checks the fields that each shape has. `readBoard` checks the other fields of each kind of shape.
 */
export const BOARD_SHAPE = {
  id: "board",
  title: "Board",
  description: "A drawing board: its layers, and its shapes from the back to the front.",
  parts: [
    {
      name: "layers",
      description: "One layer of the board.",
      fields: [
        { name: "id", kind: "key", role: "id", description: "The id of the layer." },
        { name: "name", kind: "text", role: "label", description: "The name of the layer." },
      ],
    },
    {
      name: "shapes",
      description: "One shape of the board. The order is the paint order.",
      fields: [
        { name: "id", kind: "key", role: "id", description: "The id of the shape." },
        { name: "layer", kind: "key", role: "ref", refers: { part: "layers" }, description: "The id of the layer of the shape." },
        { name: "kind", kind: "text", role: "dimension", description: "The kind of the shape: box, note, text, arrow or image." },
      ],
    },
  ],
} as const;

/** The component record of the drawing board. */
export const BOARD_RECORD = {
  id: "diagram.board",
  version: "1.1.0",
  kind: "diagram",
  places: ["page"],
  title: "Drawing board",
  hint: "Shapes, arrows, text, sticky notes and images in layers. A person draws, moves and edits shapes with a pointer or keys, and the board gives each change as an event.",
  icon: ["M4 5h16v14H4z", "M8 9h5v4H8z", "M13 11h4", "M15 8l2 3-2 3"],
  layer: "diagram",
  order: 50,
  accepts: [{ shape: "board" }],
  props: {
    $schema: "https://json-schema.org/draft/2020-12/schema",
    type: "object",
    additionalProperties: false,
    properties: {
      label: { type: "string", minLength: 1, description: "The name of the board for a person who does not see it." },
      tools: {
        type: "array",
        items: { enum: ["select", "box", "note", "text", "arrow"] },
        uniqueItems: true,
        description: "The tools in the tool bar. The default is each tool.",
      },
      readOnly: { type: "boolean", description: "With true, the board has no tool bar, and a person can only look at it, zoom and pan." },
    },
  },
  actions: [
    {
      event: "change",
      payload: {
        type: "object",
        additionalProperties: false,
        required: ["change"],
        properties: {
          change: {
            type: "object",
            required: ["op"],
            properties: { op: { enum: ["add", "remove", "update", "order", "title", "layers"] } },
            description: "A change of the board: the type `BoardChange` of `@mark1russell7/board`. The host applies it with `applyChanges`.",
          },
        },
      },
      says: "A person made one change of the board: they added, moved, changed or removed a shape, or changed the order. An undo and a redo are changes too.",
    },
  ],
  module: { href: "/shared/board/catalog.js", export: "mountBoard" },
  fits: [
    { words: ["board", "whiteboard", "draw", "diagram", "sketch"], weight: 3 },
    { words: ["shape", "arrow", "note", "sticky", "canvas", "brainstorm", "plan"], weight: 2 },
  ],
  preview: {
    props: { label: "The plan of the week" },
    rows: {
      layers: [{ id: "main", name: "Main" }],
      shapes: [
        { id: "plan", layer: "main", kind: "box", rect: { x: 0, y: 0, w: 160, h: 80 }, outline: "rounded", text: "Plan" },
        { id: "milk", layer: "main", kind: "note", rect: { x: 240, y: 0, w: 120, h: 120 }, color: "yellow", text: "Buy milk" },
        { id: "link", layer: "main", kind: "arrow", from: { shape: "plan" }, to: { shape: "milk" }, head: "arrow" },
      ],
    },
  },
  tests: {
    fit: [
      { props: {}, rows: { layers: [{ id: "main", name: "Main" }], shapes: [] } },
      { props: { readOnly: true, tools: ["select", "arrow"], label: "Read only" }, rows: { layers: [{ id: "main", name: "Main" }], shapes: [{ id: "a", layer: "main", kind: "text", at: { x: 0, y: 0 }, size: "title", text: "Hello" }] } },
      {
        props: { tools: ["box"] },
        rows: {
          layers: [{ id: "main", name: "Main" }, { id: "back", name: "Back", hidden: true }],
          shapes: [
            { id: "a", layer: "main", kind: "box", rect: { x: 0, y: 0, w: 40, h: 40 }, outline: "ellipse" },
            { id: "b", layer: "back", kind: "box", rect: { x: 80, y: 0, w: 40, h: 40 }, outline: "diamond", text: "Hidden" },
            { id: "c", layer: "main", kind: "arrow", from: { shape: "a" }, to: { at: { x: 90, y: 90 } }, head: "dot", text: "to a point" },
          ],
        },
      },
    ],
    misfit: [
      { props: {}, rows: { layers: [{ id: "main", name: "Main" }], shapes: [{ layer: "main", kind: "note", rect: { x: 0, y: 0, w: 40, h: 40 }, color: "pink", text: "No id" }] }, field: "/rows/shapes/0/id" },
      { props: {}, rows: { layers: [{ id: "main", name: "Main" }], shapes: [{ id: "a", layer: "nowhere", kind: "box", rect: { x: 0, y: 0, w: 40, h: 40 }, outline: "rect" }] }, field: "/rows/shapes/0/layer" },
      { props: { tools: ["pencil"] }, rows: { layers: [{ id: "main", name: "Main" }], shapes: [] }, field: "/props/tools/0" },
      { props: { readOnly: "yes" }, rows: { layers: [{ id: "main", name: "Main" }], shapes: [] }, field: "/props/readOnly" },
      { props: { colour: "red" }, rows: { layers: [{ id: "main", name: "Main" }], shapes: [] }, field: "/props/colour" },
      { props: { label: "" }, rows: { layers: [{ id: "main", name: "Main" }], shapes: [] }, field: "/props/label" },
    ],
  },
} as const;

/** The type of a component record of this package. It is the shape that `ComponentRecord` of `@mark1russell7/splay/catalog` has. */
export type BoardComponentRecord = typeof BOARD_RECORD;
