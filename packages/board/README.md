# @mark1russell7/board

A drawing board as data. A board has shapes, arrows, text, sticky notes, images and layers. This package has the reader and the checks of a board, and the changes between two versions of a board.

The core names no topic and has no store. A host keeps the versions of a board and sends them to its store.

## Install

```sh
pnpm add @mark1russell7/board
```

## The board document

```ts
import { emptyBoard, readBoard, type Board } from "@mark1russell7/board";

const board: Board = {
  ...emptyBoard("Week plan"),
  shapes: [
    { id: "a", layer: "main", kind: "box", rect: { x: 0, y: 0, w: 160, h: 80 }, outline: "rounded", text: "Plan" },
    { id: "n", layer: "main", kind: "note", rect: { x: 240, y: 0, w: 120, h: 120 }, color: "yellow", text: "Buy milk" },
    { id: "x", layer: "main", kind: "arrow", from: { shape: "a" }, to: { shape: "n" }, head: "arrow" },
  ],
};

const read = readBoard(JSON.parse(JSON.stringify(board)));
// read.tag is "ok", and read.value equals board.
```

- The order of `shapes` is the paint order. A later shape is on top.
- Each shape is in one layer. A renderer does not show the shapes of a hidden layer. An editor does not change the shapes of a locked layer.
- An arrow joins two ends. An end is a shape that is not an arrow, or a free point. A renderer makes the route of an arrow.
- The y axis points down. Points and rectangles have the types of `@mark1russell7/layout-contract`.

## The reader and the checks

`readBoard(value)` gives a clean board, or a list of problems. Each problem has the path of its field.

- A clean board has only the known fields. A missing optional field gets its default.
- A text keeps its spaces and its line breaks.
- `linkProblems(board)` finds repeated ids, unknown layers and bad arrow ends.
- `problemText(problem)` gives the words of a problem, for example `shapes[0].rect.w is not from 4 to 100000`.
- `BOARD_LIMITS` has the limits: the count of shapes and layers, the length of a text, and the range of a coordinate.

## Images and stored files

An image shape holds a stored file as a reference value. It is the reference of `@procedures/media`, and the board holds no byte of the file.

```ts
import { findMediaRefs } from "@procedures/media";
import { emptyBoard, readBoard } from "@mark1russell7/board";

const trip = {
  ...emptyBoard("Trip"),
  shapes: [
    {
      id: "map", layer: "main", kind: "image", rect: { x: 0, y: 0, w: 320, h: 200 }, text: "The map of the trip",
      file: { $file: "<the SHA-256 of the bytes>", type: "image/png", name: "map.png" },
    },
  ],
};

const read = readBoard(trip, { files: findMediaRefs });
```

- The option `files` is the check of the references. With `findMediaRefs`, a board has the same check as each other document type.
- Without `files`, `readBoard` examines only the form of the reference. `fileProblems(board, check)` gives the same problems for a board.
- The path of a reference is the JSON Pointer `/shapes/<n>/file`. A host gives the board as a holder of `createMediaModule`, and `media.ref.read` reads the file through the board. Thus a person who cannot read the board gets no file from it.
- Two documents that hold one file name one stored copy.
- The field `text` has the words of the image for a person who does not see it.
- A person moves, resizes and removes an image as a box. A host adds an image with the change `add`, after it stored the file.
- `mountBoard` takes the input `fileUrl(file, path)`: the address of the picture. While it gives `undefined`, the board shows a frame with the words of the image.

## Blocks and links

A block is a box of a known kind, and a link is an arrow of a known kind. A catalog has the kinds of one topic as data. The entry `/systems` has the catalog of an AI system.

```ts
import { emptyBoard, readBoard } from "@mark1russell7/board";
import { SYSTEMS } from "@mark1russell7/board/systems";

const design = {
  ...emptyBoard("Support agent"),
  shapes: [
    { id: "a", layer: "main", kind: "box", rect: { x: 0, y: 0, w: 176, h: 72 }, outline: "rounded", text: "Helper", block: "systems/agent" },
    { id: "m", layer: "main", kind: "box", rect: { x: 260, y: 0, w: 176, h: 72 }, outline: "rounded", block: "systems/model" },
    { id: "x", layer: "main", kind: "arrow", from: { shape: "a" }, to: { shape: "m" }, head: "arrow", link: "systems/call" },
  ],
};

const read = readBoard(design, { catalogs: [SYSTEMS] });
// read.tag is "ok".
```

- The parts of `SYSTEMS` are agent, model, tool, skill, workflow, data store, queue, person and outside service. Its links are call and data.
- With `catalogs`, `readBoard` refuses an unknown kind and a link that does not join two blocks. It also refuses a link that its kind does not permit.
- A call does not go to or from a data store or a queue, and a model does not start a call. Data goes between each two parts.
- Without `catalogs`, `readBoard` examines only the form of a kind id. `blockProblems(board, catalogs)` gives the same checks for a board.
- `linksBetween(catalogs, from, to)` gives the link kinds that fit two block kinds. The first one is the default of a new arrow.
- A plain box, a note and a plain arrow can be next to the blocks.

A host can give its own `BlockCatalog`. Each kind has a name, one sentence about it, a color name, an outline and an icon path.

## The facts of the blocks

The entry `/facts` holds the facts of each block of a design. They are the cost and the time of one call, the effect of a failure, the limits and a note.

```ts
import { factsOn, readFacts } from "@mark1russell7/board/facts";

const read = readFacts(
  {
    a: { cost: { value: 0.02, unit: "USD" }, time: { value: 1.5, unit: "s" } },
    m: { fails: "backup", backup: "a", how: "rate limit", limits: "200 requests per minute" },
  },
  design,
);
// read.tag is "ok", and read.value has the facts in the order of the board.
```

- The facts are a record beside the board, from the id of a block to its facts. `readBoard` removes a field that it does not know, so a shape cannot hold them.
- `readFacts` gives the clean facts, or each problem with its path, for example `facts.m.cost has no unit of USD`.
- An amount has a value and a unit. The units are the texts of `@mark1russell7/quantity`, and a host gives its currencies with `costUnits`.
- When a block fails, its users stop (`stop`), go on without it (`skip`) or use a different block (`backup`).
- `factsOn(board, facts)` removes the facts of a removed block and a backup that is gone. `sameFacts` compares two results of it.
- The field `workflow` has the key of a saved workflow. A host sets the form of a key with `workflowKey`.

## The geometry of the shapes

The entry `/shapes` has the numbers of a drawing. It uses no DOM, so a page and a server draw the same board.

```ts
import { arrowLine, boundsOf, TEXT_METRIC, visibleShapes } from "@mark1russell7/board/shapes";

const frame = boundsOf(board);
for (const shape of visibleShapes(board)) {
  if (shape.kind === "arrow") drawLine(arrowLine(board, shape));
}
```

- `arrowLine` gives the two points of an arrow. Each end is on the outline of its shape, or at its free point. It is `null` when a shape is missing.
- `borderPoint(rect, outline, toward)` gives the point on the border of a rectangle, an ellipse or a diamond.
- A text shape has no size in the document. `textRect(shape, metric)` gives an estimate. A renderer with other font sizes gives its own `TextMetric`, and `TEXT_METRIC` is the default.
- `boundsOf` gives the rectangle around the shapes of the visible layers. `layerSets` gives the ids of the hidden layers and the locked layers.

## Versions and changes

`diffBoards(a, b)` gives the changes from the board `a` to the board `b`. `applyChanges(a, changes)` applies them.

```ts
import { applyChanges, diffBoards } from "@mark1russell7/board";

const changes = diffBoards(before, after);
const next = applyChanges(before, changes);
// next.tag is "ok", and next.value equals after.
```

- A change names shapes by their ids. Thus the changes of an old version can apply to a newer version.
- A change that does not fit gives a problem, for example the removal of a shape that does not exist.
- A proposal is a set of changes against a version. A person keeps or drops each change, and `applyChanges` applies the kept changes.
- `readChanges(value)` gives a clean list of changes from an unknown value, or the problems of each bad change. A host starts it before `applyChanges`.
- `changeText(change, before)` gives the words of a change, for example `moved a box`.
- `removeShapes(board, ids)` also removes each arrow that has one of the shapes as an end.
- `ghostAdd(board, id, side, ids)` gives the changes that add a box or a note on a side of a shape, with an arrow to it. `ghostRect` finds the place: it covers no shape, and it is `null` when no place is clear.

### The change algebra

`boardChanges` is the change algebra of a board, as a plain object. A host of versions and proposals takes it, for example the entry `/versions` of `@mark1russell7/coeval`.

```ts
import { boardChanges } from "@mark1russell7/board";
import { decide, replayAt } from "@mark1russell7/coeval/versions";

const board = replayAt(boardChanges, versions, 3);
const decision = decide(boardChanges, head, proposal, [0, 2]);
```

- `boardChanges.empty()` gives the board before version 1. Its title is `EMPTY_BOARD_TITLE`, and the changes of version 1 give the real title.
- `isBoardChange(value)` tells if a value has the form of a change. `readChanges` also checks the shapes and the layers.
- The package does not import coeval. The object has the form of the type `ChangeAlgebra` of that entry.

## The board as a catalog component

The entry `/catalog` has the board as a component of a catalog of `@mark1russell7/splay`. `BOARD_RECORD` is the component record: plain data with no function. `mountBoard` is the live component that the record names.

```ts
import { mountBoard } from "@mark1russell7/board/catalog";
import { applyChanges, type BoardChange } from "@mark1russell7/board";

let board = emptyBoard("Week plan");
const mount = mountBoard(element, {
  props: { label: "The plan of the week", tools: ["select", "box", "note", "arrow"] },
  rows: board,
  theme: "light",
  emit: (event, { change }) => {
    // The host keeps the document: it applies the change, then it gives the new rows.
    const next = applyChanges(board, [change]);
    if (next.tag === "ok") mount.update((board = next.value));
  },
});
```

- The props are `tools` (the tool bar: select, box, note, text and arrow), `readOnly` and `label`. The rows are one board document.
- The event `change` has one typed `BoardChange`. The component keeps no copy of the document, so the store stays outside.
- A drag gives one change at its end. A text, a color, a step in the order and a removal are typed changes too. The section below has the pointer and the keys.
- A shape of a hidden layer is not in the picture. A shape of a locked layer does not change.
- The board makes an undo from the inverse changes, so the host gets it as new changes. An undo does not remove a newer change of an other person to the same shape.
- The view follows the shapes until a person changes the view or the board. The button Fit shows the full board again.
- The picture follows `color-scheme`, and it works from 320 CSS pixels. A table of the shapes below the picture has the same data for a person who does not see it.
- Each render has the span `board.render` and the two metrics `board.renders` and `board.render.duration`, through the input `telemetry`. Each drag and each pinch has the span `board.gesture`, with its kind, its outcome and the count of its previews. A wrong row gives a warning to the input `logger`, and the board shows the problem. It does not throw.
- A live preview of a drag and a new view give the metrics and no span, because they come many times in one second.
- The component puts its style sheet (`BOARD_CSS`) in its element. A page with a content security policy that refuses inline styles serves that text as a file.
- `BOARD_SHAPE` is the shape `board` for the registry of shapes of splay. It has the arrays `layers` and `shapes`. The record accepts it.
- The file `dist/catalog.js` imports `@mark1russell7/optional` and `@mark1russell7/rigor-generators`. A page with no bundler gives these two names in its import map.
- The test `src/catalog.test.ts` checks `BOARD_RECORDS` with `checkRecord` and `checkRecordTests` of splay. It fails when a function `mount...` of the source has no record.

### The pointer and the keys

| Work | With a pointer | With the keys |
| --- | --- | --- |
| Choose a shape | Tap it | Tab, then Enter |
| Move a shape | Drag it | The arrow keys, with Shift for a large step |
| Resize a box, a note or an image | Drag a corner | Alt and the arrow keys |
| Edit the text in place | Tap the shape two times, or use the button "Edit text" | Enter on the chosen shape |
| Save or cancel the text | Tap outside | Control and Enter, or Escape |
| Add a shape | Choose a tool, then tap | Choose a tool, then Enter on the picture |
| Draw an arrow | Drag from shape to shape, or tap the two shapes | Enter on the first shape, then on the second shape |
| Color, order and removal | The buttons of the chosen shape | The same buttons, and Delete |
| Order of the layers | The buttons of the list "Layers" | The same buttons |
| Undo and redo | The buttons | Control and Z, Control and Shift and Z |
| Zoom | The buttons, a pinch, or Control and the wheel | `+`, `-`, and `0` to fit |
| Pan | Drag the background, or use the buttons | The arrow keys with no chosen shape |

- Escape cancels a drag, and the board gives no change. A second finger cancels the drag and starts a pinch.
- The wheel scrolls the page until the picture has the focus. Then it pans the board.
- The drawing of a board that a person can change has `touch-action: none`. The bars and the table around it scroll the page as usual.

## License

MIT
