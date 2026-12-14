/**
 * The block kinds of a board, as data. A catalog has the kinds of the blocks of one topic, and the kinds of the links between them.
 *
 * - A block is a box with the field `block`. A link is an arrow with the field `link`. Each field has a kind id: `<catalog>/<kind>`.
 * - A link joins two blocks, and its kind tells which blocks it can leave and reach. An arrow with no `link` joins each shape, as before.
 * - This module names no topic. A topic is an entry of its own, for example `@mark1russell7/board/systems`.
 * - A catalog can get new kinds. It does not lose a kind, because a saved board names its kinds.
 */

import { isShapeEnd, type ArrowShape, type Board, type BoardProblem, type BoardShape, type BoxOutline, type BoxShape, type NoteColor } from "./document.ts";

/** The format of a kind id: the id of the catalog, `/`, and the id of the kind, for example `systems/data-store`. */
export const KIND_ID: RegExp = /^[a-z][a-z0-9-]{0,29}\/[a-z][a-z0-9-]{0,29}$/;

/** A kind of block. */
export interface BlockKind {
  /** The kind id of a block, for example `systems/agent`. */
  readonly id: string;
  /** The name of the kind for a person, for example `Agent`. */
  readonly name: string;
  /** One sentence that tells what a block of this kind is. */
  readonly about: string;
  /** The color of the kind. A renderer maps the name to the colors of its theme, as for a note. */
  readonly color: NoteColor;
  /** The outline of a new block. */
  readonly outline: BoxOutline;
  /** The icon of the kind: the path data of an SVG path with a stroke and no fill, in a box of 24 by 24. */
  readonly icon: string;
}

/** A kind of link between two blocks. */
export interface LinkKind {
  /** The kind id of a link, for example `systems/call`. */
  readonly id: string;
  /** The name of the kind for a person, for example `Call`. */
  readonly name: string;
  /** One sentence that tells what a link of this kind is. */
  readonly about: string;
  /** True: a renderer draws the line with dashes. */
  readonly dashed: boolean;
  /** The ids of the block kinds that the link can leave. Without it, the link can leave each kind of the catalog. */
  readonly from?: readonly string[];
  /** The ids of the block kinds that the link can reach. Without it, the link can reach each kind of the catalog. */
  readonly to?: readonly string[];
}

/** The kinds of one topic. The order is the order of a palette, and the first link kind that fits is the default of a new arrow. */
export interface BlockCatalog {
  /** The first part of each kind id of the catalog. */
  readonly id: string;
  readonly name: string;
  readonly blocks: readonly BlockKind[];
  readonly links: readonly LinkKind[];
}

/** This function gives the block kind with a kind id, or undefined. */
export function blockKindOf(catalogs: readonly BlockCatalog[], id: string | undefined): BlockKind | undefined {
  for (const catalog of catalogs) for (const kind of catalog.blocks) if (kind.id === id) return kind;
  return undefined;
}

/** This function gives the link kind with a kind id, or undefined. */
export function linkKindOf(catalogs: readonly BlockCatalog[], id: string | undefined): LinkKind | undefined {
  for (const catalog of catalogs) for (const kind of catalog.links) if (kind.id === id) return kind;
  return undefined;
}

/**
 * This function gives the link kinds that can go from one block kind to an other block kind, in the order of the catalog.
 * Two kinds of different catalogs, or an unknown kind, have no link kind.
 */
export function linksBetween(catalogs: readonly BlockCatalog[], from: string | undefined, to: string | undefined): readonly LinkKind[] {
  if (from === undefined || to === undefined) return [];
  const catalog = catalogs.find((c) => c.blocks.some((kind) => kind.id === from) && c.blocks.some((kind) => kind.id === to));
  return catalog ? catalog.links.filter((link) => (link.from?.includes(from) ?? true) && (link.to?.includes(to) ?? true)) : [];
}

/** This function tells if a shape is a block: a box with a block kind. */
export function isBlock(shape: BoardShape | undefined): shape is BoxShape & { readonly block: string } {
  return shape?.kind === "box" && shape.block !== undefined;
}

/**
 * This function gives the problems of the blocks and the links of a board against its catalogs.
 * A problem is an unknown kind, a link with an end that is not a block, or a link that its kind does not permit.
 */
export function blockProblems(board: Board, catalogs: readonly BlockCatalog[]): readonly BoardProblem[] {
  const out: BoardProblem[] = [];
  const shapes = new Map(board.shapes.map((shape) => [shape.id, shape]));
  board.shapes.forEach((shape, i) => {
    if (isBlock(shape) && !blockKindOf(catalogs, shape.block)) out.push({ path: ["shapes", i, "block"], problem: `names the unknown block kind ${shape.block}` });
    if (shape.kind === "arrow" && shape.link !== undefined) out.push(...linkIssues(shape, i, shapes, catalogs));
  });
  return out;
}

function linkIssues(arrow: ArrowShape, i: number, shapes: ReadonlyMap<string, BoardShape>, catalogs: readonly BlockCatalog[]): readonly BoardProblem[] {
  const link = linkKindOf(catalogs, arrow.link);
  if (!link) return [{ path: ["shapes", i, "link"], problem: `names the unknown link kind ${arrow.link}` }];
  const [from, to] = [arrow.from, arrow.to].map((end) => (isShapeEnd(end) ? shapes.get(end.shape) : undefined));
  if (!isBlock(from) || !isBlock(to)) {
    const bad = ([["from", from], ["to", to]] as const).filter(([, shape]) => !isBlock(shape));
    return bad.map(([side]) => ({ path: ["shapes", i, side], problem: `is not a block: the link ${link.name} joins two blocks` }));
  }
  const [a, b] = [blockKindOf(catalogs, from.block), blockKindOf(catalogs, to.block)];
  // An unknown block kind has its own problem at the block.
  if (!a || !b || linksBetween(catalogs, a.id, b.id).includes(link)) return [];
  return [{ path: ["shapes", i, "link"], problem: `cannot go from ${a.name} to ${b.name}: the link ${link.name} does not join them` }];
}
