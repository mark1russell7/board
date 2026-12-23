/**
 * The check of the files of a board. A board holds a stored file as a reference value, `{ "$file": <id> }`.
 *
 * - Each document type checks its references with one function of the media home, `findMediaRefs` of `@procedures/media`.
 * - The core does not import that package. A host gives the function as a parameter, as it gives the catalogs of the blocks.
 */

import type { Board, BoardProblem } from "./document.ts";

/** A problem of a reference: the JSON Pointer of the bad value in the board, and its words. */
export interface FileIssue {
  readonly at: string;
  readonly message: string;
}

/** The check of the references of a document. The function `findMediaRefs` of `@procedures/media` has this form. */
export type FileCheck = (document: unknown) => { readonly tag: "ok" } | { readonly tag: "err"; readonly error: readonly FileIssue[] };

/** This function gives the path of a JSON Pointer. A token with only digits is the place of an item in a list. */
const pathOf = (pointer: string): readonly (string | number)[] =>
  pointer.split("/").slice(1).map((token) => (/^\d+$/.test(token) ? Number(token) : token.replaceAll("~1", "/").replaceAll("~0", "~")));

/** This function gives the problems of the file references of a board, with the check of the host. */
export function fileProblems(board: Board, check: FileCheck): readonly BoardProblem[] {
  const found = check(board);
  return found.tag === "ok" ? [] : found.error.map(({ at, message }) => ({ path: pathOf(at), problem: `is not correct: ${message}` }));
}
