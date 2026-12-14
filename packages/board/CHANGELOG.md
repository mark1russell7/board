# @mark1russell7/board

## 0.2.0

### Minor Changes

- 16af723: A box can be a block of a catalog (`BoxShape.block`), and an arrow can be a link (`ArrowShape.link`). `readBoard` takes the catalogs of the host and refuses an unknown kind or a link that does not fit. `blockProblems`, `linksBetween`, `blockKindOf`, `linkKindOf` and `isBlock` are new. The new entry `/systems` has the nine parts of an AI system, with calls and data.

## 0.1.1

### Patch Changes

- 9629c24: The new export `boardChanges` is the change algebra of a board, as a plain object, for a host of versions and proposals. `isBoardChange` tells if a value has the form of a change.
