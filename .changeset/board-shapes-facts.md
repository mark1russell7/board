---
"@mark1russell7/board": patch
---

Two new entries, and arrows that touch their shapes.

- The entry `/shapes` has the geometry of a board for each renderer: the rectangle of a text with the metric of the renderer, the border point of a rectangle, an ellipse and a diamond, the line of an arrow, the rectangle around the visible shapes, and the hidden and locked layers.
- The entry `/facts` has the facts of the blocks of a design: the cost and the time of one call, the effect of a failure, the limits and a note. `readFacts` names each bad field with its path, and `factsOn` removes the facts of a removed block.
- The board component draws an arrow to the outline of an ellipse and a diamond. Before, the arrow stopped at the rectangle around the shape.
