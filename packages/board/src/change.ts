/** The change of a board as data: its type and its ops. The reader (`read.ts`) and the changes (`changes.ts`) use it. */

import type { BoardLayer, BoardShape } from "./document.ts";

/** A change of a board. */
export type BoardChange =
  /** A new shape at the place `index` of the paint order. */
  | { readonly op: "add"; readonly shape: BoardShape; readonly index: number }
  /** The removal of a shape. */
  | { readonly op: "remove"; readonly id: string }
  /** A new value of a shape, with the same id. */
  | { readonly op: "update"; readonly shape: BoardShape }
  /** A new paint order. A shape that `ids` does not name keeps its order, after the named shapes. */
  | { readonly op: "order"; readonly ids: readonly string[] }
  /** A new title. */
  | { readonly op: "title"; readonly title: string }
  /** New layers. */
  | { readonly op: "layers"; readonly layers: readonly BoardLayer[] };

/** The ops of a board change, in a fixed order. */
export const BOARD_CHANGE_OPS: readonly BoardChange["op"][] = ["add", "remove", "update", "order", "title", "layers"];
