---
"@mark1russell7/board": patch
---

The new entry `/catalog` has the drawing board as a component of a catalog: the component record `BOARD_RECORD`, the mount function `mountBoard`, the shape `BOARD_SHAPE` and the telemetry of each render and each gesture. The props are the tools, the read-only flag and the label. The rows are one board document, and each change of a person is an event with a typed `BoardChange`.

A person moves and resizes shapes with a pointer, draws an arrow from shape to shape, edits a text in place, sets the color of a note, changes the order of shapes and layers, zooms, pans, and takes a change back. Each of these has a path with the keys too.
