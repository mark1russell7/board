# Roadmap

This file is the plan of board. The Status page of the site reads it, and the tracker of the project mirrors it.

| ID | Item | Status | Summary |
| --- | --- | --- | --- |
| R1 | The first package | open | Make the first package with `pnpm package add`, and replace the first site with a demo. |
| R2 | The change algebra of a board | in progress | `boardChanges` gives `diffBoards`, `applyChanges`, `readBoard` and the change words as one plain object. A host of versions takes it. |
| R3 | Blocks and links | in progress | A box can be a block of a catalog, and an arrow can be a link. The entry `/systems` has the nine parts of an AI system, with calls and data. |
| R4 | Images | in progress | An image shape holds a stored file as a reference value. A host reads the bytes through the board. A tool that stores a new file comes later. |
| R5 | The geometry of the shapes | done | The entry `/shapes` gives the rectangles, the arrow lines and the visible layers to each renderer. The board component uses it, so an arrow touches an ellipse and a diamond. |
| R6 | The facts of the blocks | done | The entry `/facts` holds the cost, the time, the effect of a failure and the limits of each block. `readFacts` names each problem with its path. |
