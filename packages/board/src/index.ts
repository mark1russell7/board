/**
 * The board core: a board document of shapes, arrows, text, sticky notes, images and layers, its reader and checks, and the changes between its versions.
 * The core names no topic and has no store. A host keeps the versions and the proposals.
 */

export * from "./document.ts";
export * from "./blocks.ts";
export * from "./files.ts";
export * from "./read.ts";
export * from "./changes.ts";
export * from "./ghost.ts";
