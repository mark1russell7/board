import { describe, expect, it } from "vitest";
import { fakeHost, type FakeElement } from "../test/fake-page.ts";
import { movedShape, resizedShape, textChanges } from "./catalog-edit.ts";
import { boxOf } from "./catalog-geometry.ts";
import { mountBoard, type BoardMountInput } from "./catalog-mount.ts";
import {
  BOARD_LIMITS, SHAPE_KINDS, applyChanges, changeText, diffBoards, emptyBoard, fileProblems, isBoardChange, problemText, readBoard, readChanges,
  type Board, type BoardChange, type BoardShape, type FileCheck, type ImageShape,
} from "./index.ts";

// The tests of the image shape: a shape that holds a stored file as a reference value, `{ "$file": <id> }`.

const MAP_ID = "a1".repeat(32);
const image = (id: string, extra: Partial<ImageShape> = {}): ImageShape => ({ id, layer: "main", kind: "image", rect: { x: 10, y: 20, w: 300, h: 200 }, file: { $file: MAP_ID, type: "image/png", name: "map.png" }, ...extra });
const note: BoardShape = { id: "n", layer: "main", kind: "note", rect: { x: 400, y: 0, w: 120, h: 120 }, color: "yellow", text: "The route" };
const boardOf = (...shapes: BoardShape[]): Board => ({ ...emptyBoard("Trip"), shapes });
const problemsOf = (value: unknown, files?: FileCheck): string[] => {
  const read = readBoard(value, { files });
  return read.tag === "err" ? read.error.map(problemText) : [];
};

describe("an image shape", () => {
  it("opens the same after a save, with its file reference at /shapes/<n>/file", () => {
    const board = boardOf(note, image("m", { text: "The map of the trip" }), image("bare", { file: { $file: MAP_ID } }));
    const read = readBoard(JSON.parse(JSON.stringify(board)));
    expect(read).toEqual({ tag: "ok", value: board });
    expect(SHAPE_KINDS).toContain("image");
  });

  it("drops each unknown field of the shape and of its reference", () => {
    const read = readBoard({ ...boardOf(), shapes: [{ ...image("m"), junk: 1, file: { $file: MAP_ID, size: 9 } }] });
    expect(read.tag === "ok" && read.value.shapes).toEqual([image("m", { file: { $file: MAP_ID } })]);
  });

  it("gives the path of each bad field of a reference", () => {
    const bad = (file: unknown): string[] => problemsOf({ ...boardOf(), shapes: [{ ...image("m"), file }] });
    expect(bad(undefined)).toEqual(["shapes[0].file is not a record"]);
    expect(bad("https://example.com/map.png")).toEqual(["shapes[0].file is not a record"]);
    for (const id of [undefined, 7, "map.png", MAP_ID.toUpperCase(), `${MAP_ID}0`]) expect(bad({ $file: id })).toEqual(["shapes[0].file.$file is not the id of a file: a SHA-256 in 64 lowercase hex characters"]);
    expect(bad({ $file: MAP_ID, type: 3, name: "x".repeat(BOARD_LIMITS.fileText + 1) })).toEqual(["shapes[0].file.type is not a text", "shapes[0].file.name has more than 255 characters"]);
    expect(problemsOf({ ...boardOf(), shapes: [{ ...image("m"), rect: { x: 0, y: 0, w: 1, h: 10 } }] })).toEqual(["shapes[0].rect.w is not from 4 to 100000"]);
  });

  it("applies the check of the host to the clean board, with the paths of the board", () => {
    const seen: unknown[] = [];
    const check: FileCheck = (document) => {
      seen.push(document);
      return { tag: "err", error: [{ at: "/shapes/1/file/type", message: "The field type is a media type in lowercase" }] };
    };
    const board = boardOf(note, image("m", { file: { $file: MAP_ID, type: "PNG" } }));
    expect(problemsOf(board, check)).toEqual(["shapes[1].file.type is not correct: The field type is a media type in lowercase"]);
    expect(seen).toEqual([board]);
    expect(problemsOf(board, () => ({ tag: "ok" }))).toEqual([]);
    expect(fileProblems(board, check)).toEqual([{ path: ["shapes", 1, "file", "type"], problem: "is not correct: The field type is a media type in lowercase" }]);
  });
});

describe("the changes of an image shape", () => {
  it("come back from a list of changes, and rebuild the board", () => {
    const start = emptyBoard("Trip");
    const board = boardOf(image("m"), note);
    const changes = readChanges(JSON.parse(JSON.stringify(diffBoards(start, board))));
    const next = changes.tag === "ok" ? applyChanges(start, changes.value) : changes;
    expect(next).toEqual({ tag: "ok", value: board });
    expect(diffBoards(start, board).every(isBoardChange)).toBe(true);
  });

  it("has words for a person", () => {
    const board = boardOf(image("m"));
    expect(changeText({ op: "add", shape: image("m"), index: 0 }, emptyBoard("Trip"))).toBe("added an image");
    expect(changeText({ op: "update", shape: { ...image("m"), rect: { x: 0, y: 0, w: 300, h: 200 } } }, board)).toBe("moved an image");
    expect(changeText({ op: "update", shape: { ...image("m"), file: { $file: "b2".repeat(32) } } }, board)).toBe("changed an image");
    expect(changeText({ op: "remove", id: "m" }, board)).toBe("removed an image");
  });

  it("moves and resizes the image, and keeps its file", () => {
    const shape = image("m");
    expect(boxOf(shape)).toEqual(shape.rect);
    expect(movedShape(shape, 5, -5)).toEqual({ ...shape, rect: { x: 15, y: 15, w: 300, h: 200 } });
    expect(resizedShape(shape, "se", 10, 20)).toEqual({ ...shape, rect: { x: 10, y: 20, w: 310, h: 220 } });
    expect(textChanges(boardOf(shape), { ...shape, text: "Old" }, "")).toEqual([{ op: "update", shape }]);
  });
});

describe("the board component with an image", () => {
  function mounted(rows: Board, fileUrl?: BoardMountInput["fileUrl"]) {
    const host = fakeHost();
    const events: BoardChange[] = [];
    const mount = mountBoard(host as unknown as HTMLElement, { rows, fileUrl, emit: (_event, { change }) => void events.push(change) });
    const stage = host.byClass("board-stage")[0]!;
    const group = (id: string): FakeElement => stage.find((e) => e.getAttribute("data-shape") === id)[0]!;
    return { host, events, mount, group };
  }

  it("draws the address that the host gives for the reference", () => {
    const asked: unknown[] = [];
    const { group } = mounted(boardOf(note, image("m", { text: "The map" })), (file, path) => (asked.push([file, path]), "blob:map"));
    expect(asked).toContainEqual([{ $file: MAP_ID, type: "image/png", name: "map.png" }, "/shapes/1/file"]);
    const [picture] = group("m").byTag("image");
    expect([picture!.getAttribute("href"), picture!.getAttribute("x"), picture!.getAttribute("width"), picture!.getAttribute("height")]).toEqual(["blob:map", "10", "300", "200"]);
    expect(group("m").getAttribute("aria-label")).toBe("Image: The map");
  });

  it("shows a frame with the words of the image when the host has no address yet, and the image after an update", () => {
    let url: string | undefined;
    const board = boardOf(image("m"));
    const { group, host, mount } = mounted(board, () => url);
    expect(group("m").byTag("image")).toEqual([]);
    expect(group("m").textContent).toBe("map.png");
    expect(host.byTag("tbody")[0]!.byTag("td").map((td) => td.textContent)).toEqual(["Image", "map.png", "Main"]);
    url = "blob:map";
    mount.update(board);
    expect(group("m").byTag("image")).toHaveLength(1);
    expect(mounted(board).group("m").byTag("image")).toEqual([]);
  });

  it("never uses the id of a file as an address", () => {
    const { group } = mounted(boardOf(image("m", { file: { $file: MAP_ID } })));
    expect(group("m").getAttribute("aria-label")).toBe("Image");
    expect(group("m").textContent).toBe("Image");
  });
});
