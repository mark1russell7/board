# @mark1russell7/board

## 0.3.3

### Patch Changes

- Release the files that the current dependencies build. The shipped files differed from npm at the same version, and no code of the package changed (a dependency or tool update).

## 0.3.2

### Patch Changes

- 1dc3ad0: Two new entries, and arrows that touch their shapes.
  
  - The entry `/shapes` has the geometry of a board for each renderer: the rectangle of a text with the metric of the renderer, the border point of a rectangle, an ellipse and a diamond, the line of an arrow, the rectangle around the visible shapes, and the hidden and locked layers.
  - The entry `/facts` has the facts of the blocks of a design: the cost and the time of one call, the effect of a failure, the limits and a note. `readFacts` names each bad field with its path, and `factsOn` removes the facts of a removed block.
  - The board component draws an arrow to the outline of an ellipse and a diamond. Before, the arrow stopped at the rectangle around the shape.

## 0.3.1

### Patch Changes

- 2712c85: `ghostAdd` gives the changes that add a box or a note on a side of a shape, with an arrow to it. `ghostRect` is its place rule: the place does not cover a shape, and it is `null` when no place is clear. `GHOST_LIMITS` has the gap and the number of places that the rule tries, and `GHOST_SIDES` has the four sides.

## 0.3.0

### Minor Changes

- b4d20f7: A board can hold an image: a shape with a stored file as a reference value, `{ "$file": <id> }`. The option `files` of `readBoard` takes the check of the media documents, and `fileProblems` gives its problems. `mountBoard` draws the image from the address that the input `fileUrl` gives. A minor version before 1.0.0, because `BoardShape` has a new kind: a `switch` over each kind needs a case for `image`.

## 0.2.3

### Patch Changes

- 2c7bb46: The declarations of the build mark each exported name with `export`, because the new version of the build tool prints them so. The API is the same.

## 0.2.2

### Patch Changes

- 67f6743: `readChanges` gives a clean list of changes from an unknown value, or the problems of each bad change with their paths. It has the rules of `readBoard` for each shape and each layer. `CHANGES_MAX` is its default limit of the list, and the option `max` sets a different limit.

## 0.2.1

### Patch Changes

- 3ce8708: The new entry `/catalog` has the drawing board as a component of a catalog: the component record `BOARD_RECORD`, the mount function `mountBoard`, the shape `BOARD_SHAPE` and the telemetry of each render and each gesture. The props are the tools, the read-only flag and the label. The rows are one board document, and each change of a person is an event with a typed `BoardChange`.
  
  A person moves and resizes shapes with a pointer, draws an arrow from shape to shape, edits a text in place, sets the color of a note, changes the order of shapes and layers, zooms, pans, and takes a change back. Each of these has a path with the keys too.

## 0.2.0

### Minor Changes

- 16af723: A box can be a block of a catalog (`BoxShape.block`), and an arrow can be a link (`ArrowShape.link`). `readBoard` takes the catalogs of the host and refuses an unknown kind or a link that does not fit. `blockProblems`, `linksBetween`, `blockKindOf`, `linkKindOf` and `isBlock` are new. The new entry `/systems` has the nine parts of an AI system, with calls and data.

## 0.1.1

### Patch Changes

- 9629c24: The new export `boardChanges` is the change algebra of a board, as a plain object, for a host of versions and proposals. `isBoardChange` tells if a value has the form of a change.
