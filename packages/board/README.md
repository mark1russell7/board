# @mark1russell7/board

A drawing board as data. A board has shapes, arrows, text, sticky notes and layers. This package has the reader and the checks of a board, and the changes between two versions of a board.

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
- `changeText(change, before)` gives the words of a change, for example `moved a box`.
- `removeShapes(board, ids)` also removes each arrow that has one of the shapes as an end.

### The change algebra

`boardChanges` is the change algebra of a board, as a plain object. A host of versions and proposals takes it, for example the entry `/versions` of `@mark1russell7/coeval`.

```ts
import { boardChanges } from "@mark1russell7/board";
import { decide, replayAt } from "@mark1russell7/coeval/versions";

const board = replayAt(boardChanges, versions, 3);
const decision = decide(boardChanges, head, proposal, [0, 2]);
```

- `boardChanges.empty()` gives the board before version 1. Its title is `EMPTY_BOARD_TITLE`, and the changes of version 1 give the real title.
- `isBoardChange(value)` tells if a value has the form of a change. `applyChanges` and `readBoard` check the shapes and the layers.
- The package does not import coeval. The object has the form of the type `ChangeAlgebra` of that entry.

## License

MIT
